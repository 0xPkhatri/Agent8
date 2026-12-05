// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { IERC20Minimal, WardAmmDex } from "./WardAmmDex.sol";

/**
 * @title WardVault
 * @notice Wall 2 fail-closed on-chain guardrailed DeFi vault for autonomous AI agents on Hedera.
 *
 * Security Invariants (SECURITY.md):
 *  - Fail-closed zero defaults until owner explicitly sets limits.
 *  - ZERO withdraw capability for agent EOAs (withdraw is strictly onlyOwner).
 *  - Routine trades (<= autoApproveUsd) execute immediately within hard caps, daily cap, cooldown & slippage.
 *  - Large trades (autoApproveUsd < trade <= maxTradeUsd) queue as PENDING for explicit owner approval/cancel.
 *  - Irreversible quarantine permanently revokes compromised agents; clean Gen-2 keys must be added instead.
 */
contract WardVault {
    uint256 public constant BPS_DENOM = 10_000;
    uint256 public constant BASE_SCALE = 1e8;

    enum ProposalStatus {
        NONE,
        PENDING,
        EXECUTED,
        CANCELLED
    }

    struct Limits {
        uint256 maxTradeUsd; // 6 decimals (e.g., 50_000000 = $50)
        uint256 autoApproveUsd; // 6 decimals (e.g., 25_000000 = $25)
        uint256 maxDailyUsd; // 6 decimals (e.g., 200_000000 = $200)
        uint256 cooldownSec; // minimum seconds between executed trades
        uint256 maxSlippageBps; // max bps deviation vs DEX spot price (e.g., 200 = 2%)
        bool paused;
    }

    struct Proposal {
        uint256 id;
        address agent;
        bool buyBase;
        uint256 amountIn;
        uint256 minOut;
        uint256 tradeUsd6;
        bytes32 hcsAuditHash;
        string reason;
        uint256 createdAt;
        ProposalStatus status;
    }

    address public immutable owner;
    WardAmmDex public immutable dex;
    IERC20Minimal public immutable baseToken; // wHBAR (8 decimals)
    IERC20Minimal public immutable quoteToken; // wUSDC (6 decimals)

    Limits public limits;
    uint256 public lastTradeAt;
    uint256 public lastSpendDay;
    uint256 public spentTodayUsd;

    mapping(address => bool) public activeAgents;
    mapping(address => bool) public quarantinedAgents;
    address[] private _agentList;
    mapping(address => bool) private _knownAgent;

    uint256 public nextProposalId;
    mapping(uint256 => Proposal) private _proposals;

    uint256 private _locked = 1;

    error OnlyOwner();
    error NotActiveAgent(address caller);
    error AgentAlreadyQuarantined(address agent);
    error VaultPaused();
    error VaultNotConfigured();
    error ReentrantCall();
    error InvalidAddress();
    error InvalidLimits();
    error ZeroAmount();
    error InvalidReasonLength();
    error ExceedsMaxTrade(uint256 tradeUsd6, uint256 maxTradeUsd);
    error ExceedsAutoApprove(uint256 tradeUsd6, uint256 autoApproveUsd);
    error ExceedsDailyLimit(uint256 projectedUsd6, uint256 maxDailyUsd);
    error CooldownActive(uint256 nextAllowedAt, uint256 currentTime);
    error SlippageExceeded(uint256 minOut, uint256 requiredMinOut);
    error InsufficientVaultBalance(address token, uint256 required, uint256 available);
    error ProposalNotPending(uint256 proposalId);
    error TransferFailed();

    event LimitsUpdated(
        uint256 maxTradeUsd,
        uint256 autoApproveUsd,
        uint256 maxDailyUsd,
        uint256 cooldownSec,
        uint256 maxSlippageBps
    );
    event PausedSet(bool paused);
    event AgentAdded(address indexed agent);
    event AgentQuarantined(address indexed agent, string reason);
    event TradeExecuted(
        address indexed actor,
        bool buyBase,
        uint256 amountIn,
        uint256 amountOut,
        uint256 tradeUsd6,
        bytes32 indexed hcsAuditHash,
        string reason
    );
    event TradeProposed(
        uint256 indexed proposalId,
        address indexed agent,
        bool buyBase,
        uint256 amountIn,
        uint256 minOut,
        uint256 tradeUsd6,
        bytes32 indexed hcsAuditHash,
        string reason
    );
    event ProposalApproved(uint256 indexed proposalId, address indexed owner);
    event ProposalCancelled(uint256 indexed proposalId, address indexed owner);
    event OwnerWithdrew(address indexed token, address indexed to, uint256 amount);
    event NativeWithdrew(address indexed to, uint256 amount);

    modifier onlyOwner() {
        if (msg.sender != owner) revert OnlyOwner();
        _;
    }

    modifier onlyActiveAgent() {
        if (!activeAgents[msg.sender]) revert NotActiveAgent(msg.sender);
        _;
    }

    modifier nonReentrant() {
        if (_locked != 1) revert ReentrantCall();
        _locked = 2;
        _;
        _locked = 1;
    }

    constructor(address _dex) {
        if (_dex == address(0)) revert InvalidAddress();
        owner = msg.sender;
        dex = WardAmmDex(_dex);
        baseToken = dex.baseToken();
        quoteToken = dex.quoteToken();
        // Fail-closed: `limits` intentionally remains all-zero until owner calls setLimits().
    }

    receive() external payable {}

    // -------------------------------------------------------------------------
    // Owner Configuration & Fleet Governance
    // -------------------------------------------------------------------------

    function setLimits(
        uint256 _maxTradeUsd,
        uint256 _autoApproveUsd,
        uint256 _maxDailyUsd,
        uint256 _cooldownSec,
        uint256 _maxSlippageBps
    ) external onlyOwner {
        if (
            _maxTradeUsd == 0 ||
            _maxDailyUsd == 0 ||
            _autoApproveUsd > _maxTradeUsd ||
            _maxTradeUsd > _maxDailyUsd ||
            _maxSlippageBps == 0 ||
            _maxSlippageBps > 5_000
        ) {
            revert InvalidLimits();
        }

        limits.maxTradeUsd = _maxTradeUsd;
        limits.autoApproveUsd = _autoApproveUsd;
        limits.maxDailyUsd = _maxDailyUsd;
        limits.cooldownSec = _cooldownSec;
        limits.maxSlippageBps = _maxSlippageBps;

        emit LimitsUpdated(_maxTradeUsd, _autoApproveUsd, _maxDailyUsd, _cooldownSec, _maxSlippageBps);
    }

    function setPaused(bool _paused) external onlyOwner {
        limits.paused = _paused;
        emit PausedSet(_paused);
    }

    function addAgent(address agent) external onlyOwner {
        if (agent == address(0)) revert InvalidAddress();
        if (quarantinedAgents[agent]) revert AgentAlreadyQuarantined(agent);

        activeAgents[agent] = true;
        if (!_knownAgent[agent]) {
            _knownAgent[agent] = true;
            _agentList.push(agent);
        }
        emit AgentAdded(agent);
    }

    function quarantineAgent(address agent, string calldata reason) external onlyOwner {
        if (agent == address(0)) revert InvalidAddress();
        activeAgents[agent] = false;
        quarantinedAgents[agent] = true;
        if (!_knownAgent[agent]) {
            _knownAgent[agent] = true;
            _agentList.push(agent);
        }
        emit AgentQuarantined(agent, reason);
    }

    // -------------------------------------------------------------------------
    // Owner-Only Withdrawals (Agents Have ZERO Withdraw Capability)
    // -------------------------------------------------------------------------

    function withdraw(address token, uint256 amount, address to) external onlyOwner nonReentrant {
        if (token == address(0) || to == address(0)) revert InvalidAddress();
        if (amount == 0) revert ZeroAmount();
        if (!IERC20Minimal(token).transfer(to, amount)) revert TransferFailed();
        emit OwnerWithdrew(token, to, amount);
    }

    function withdrawNative(uint256 amount, address payable to) external onlyOwner nonReentrant {
        if (to == address(0)) revert InvalidAddress();
        if (amount == 0) revert ZeroAmount();
        (bool ok, ) = to.call{ value: amount }("");
        if (!ok) revert TransferFailed();
        emit NativeWithdrew(to, amount);
    }

    // -------------------------------------------------------------------------
    // Agent Routine Execution & Large-Trade Review-Before-Settle
    // -------------------------------------------------------------------------

    /**
     * @notice Routine autonomous swap within autoApproveUsd, maxDailyUsd, cooldown & slippage bounds.
     */
    function executeTrade(
        bool buyBase,
        uint256 amountIn,
        uint256 minOut,
        bytes32 hcsAuditHash,
        string calldata reason
    ) external onlyActiveAgent nonReentrant returns (uint256 amountOut) {
        _requireConfiguredAndUnpaused();
        _validateReason(reason);
        if (amountIn == 0) revert ZeroAmount();

        uint256 tradeUsd6 = estimateTradeUsd6(buyBase, amountIn);
        if (tradeUsd6 > limits.maxTradeUsd) revert ExceedsMaxTrade(tradeUsd6, limits.maxTradeUsd);
        if (tradeUsd6 > limits.autoApproveUsd) {
            revert ExceedsAutoApprove(tradeUsd6, limits.autoApproveUsd);
        }

        _enforceCooldown();
        _enforceAndRecordDailySpend(tradeUsd6);
        _enforceSlippage(buyBase, amountIn, minOut);

        amountOut = _executeSwap(buyBase, amountIn, minOut);
        lastTradeAt = block.timestamp;

        emit TradeExecuted(msg.sender, buyBase, amountIn, amountOut, tradeUsd6, hcsAuditHash, reason);
    }

    /**
     * @notice Queues a large trade (> autoApproveUsd, <= maxTradeUsd) for explicit owner approval.
     */
    function proposeTrade(
        bool buyBase,
        uint256 amountIn,
        uint256 minOut,
        bytes32 hcsAuditHash,
        string calldata reason
    ) external onlyActiveAgent returns (uint256 proposalId) {
        _requireConfiguredAndUnpaused();
        _validateReason(reason);
        if (amountIn == 0) revert ZeroAmount();

        uint256 tradeUsd6 = estimateTradeUsd6(buyBase, amountIn);
        if (tradeUsd6 > limits.maxTradeUsd) revert ExceedsMaxTrade(tradeUsd6, limits.maxTradeUsd);
        _enforceSlippage(buyBase, amountIn, minOut);

        proposalId = nextProposalId++;
        _proposals[proposalId] = Proposal({
            id: proposalId,
            agent: msg.sender,
            buyBase: buyBase,
            amountIn: amountIn,
            minOut: minOut,
            tradeUsd6: tradeUsd6,
            hcsAuditHash: hcsAuditHash,
            reason: reason,
            createdAt: block.timestamp,
            status: ProposalStatus.PENDING
        });

        emit TradeProposed(
            proposalId,
            msg.sender,
            buyBase,
            amountIn,
            minOut,
            tradeUsd6,
            hcsAuditHash,
            reason
        );
    }

    /**
     * @notice Owner approves and executes a pending large-trade proposal.
     */
    function approveProposal(uint256 proposalId) external onlyOwner nonReentrant returns (uint256 amountOut) {
        _requireConfiguredAndUnpaused();
        Proposal storage p = _proposals[proposalId];
        if (p.status != ProposalStatus.PENDING) revert ProposalNotPending(proposalId);
        if (quarantinedAgents[p.agent]) revert AgentAlreadyQuarantined(p.agent);

        uint256 liveTradeUsd6 = estimateTradeUsd6(p.buyBase, p.amountIn);
        if (liveTradeUsd6 > limits.maxTradeUsd) {
            revert ExceedsMaxTrade(liveTradeUsd6, limits.maxTradeUsd);
        }

        _enforceAndRecordDailySpend(liveTradeUsd6);
        _enforceSlippage(p.buyBase, p.amountIn, p.minOut);

        p.status = ProposalStatus.EXECUTED;
        amountOut = _executeSwap(p.buyBase, p.amountIn, p.minOut);
        lastTradeAt = block.timestamp;

        emit ProposalApproved(proposalId, msg.sender);
        emit TradeExecuted(p.agent, p.buyBase, p.amountIn, amountOut, liveTradeUsd6, p.hcsAuditHash, p.reason);
    }

    /**
     * @notice Owner cancels a pending proposal.
     */
    function cancelProposal(uint256 proposalId) external onlyOwner {
        Proposal storage p = _proposals[proposalId];
        if (p.status != ProposalStatus.PENDING) revert ProposalNotPending(proposalId);
        p.status = ProposalStatus.CANCELLED;
        emit ProposalCancelled(proposalId, msg.sender);
    }

    // -------------------------------------------------------------------------
    // Views & Valuation Helpers
    // -------------------------------------------------------------------------

    function estimateTradeUsd6(bool buyBase, uint256 amountIn) public view returns (uint256) {
        if (buyBase) {
            return amountIn; // input is wUSDC (6 decimals)
        }
        return (amountIn * dex.spotPriceUsd6()) / BASE_SCALE;
    }

    function getLimits() external view returns (Limits memory) {
        return limits;
    }

    function getBalances()
        external
        view
        returns (uint256 nativeHbar, uint256 baseBalance, uint256 quoteBalance)
    {
        return (address(this).balance, baseToken.balanceOf(address(this)), quoteToken.balanceOf(address(this)));
    }

    function getSpentTodayUsd() external view returns (uint256) {
        if ((block.timestamp / 1 days) != lastSpendDay) {
            return 0;
        }
        return spentTodayUsd;
    }

    function getAgents()
        external
        view
        returns (address[] memory agents, bool[] memory active, bool[] memory quarantined)
    {
        uint256 len = _agentList.length;
        agents = new address[](len);
        active = new bool[](len);
        quarantined = new bool[](len);
        for (uint256 i = 0; i < len; i++) {
            address a = _agentList[i];
            agents[i] = a;
            active[i] = activeAgents[a];
            quarantined[i] = quarantinedAgents[a];
        }
    }

    function getProposal(uint256 proposalId) external view returns (Proposal memory) {
        return _proposals[proposalId];
    }

    // -------------------------------------------------------------------------
    // Internal Guardrail Checks
    // -------------------------------------------------------------------------

    function _requireConfiguredAndUnpaused() internal view {
        if (limits.paused) revert VaultPaused();
        if (limits.maxTradeUsd == 0 || limits.maxDailyUsd == 0) revert VaultNotConfigured();
    }

    function _validateReason(string calldata reason) internal pure {
        uint256 len = bytes(reason).length;
        if (len == 0 || len > 240) revert InvalidReasonLength();
    }

    function _enforceCooldown() internal view {
        if (lastTradeAt > 0 && limits.cooldownSec > 0) {
            uint256 nextAllowed = lastTradeAt + limits.cooldownSec;
            if (block.timestamp < nextAllowed) {
                revert CooldownActive(nextAllowed, block.timestamp);
            }
        }
    }

    function _enforceAndRecordDailySpend(uint256 tradeUsd6) internal {
        uint256 today = block.timestamp / 1 days;
        if (today != lastSpendDay) {
            lastSpendDay = today;
            spentTodayUsd = 0;
        }
        uint256 projected = spentTodayUsd + tradeUsd6;
        if (projected > limits.maxDailyUsd) {
            revert ExceedsDailyLimit(projected, limits.maxDailyUsd);
        }
        spentTodayUsd = projected;
    }

    function _enforceSlippage(bool buyBase, uint256 amountIn, uint256 minOut) internal view {
        uint256 priceUsd6 = dex.spotPriceUsd6();
        uint256 idealOut = buyBase
            ? (amountIn * BASE_SCALE) / priceUsd6
            : (amountIn * priceUsd6) / BASE_SCALE;

        uint256 requiredMinOut = (idealOut * (BPS_DENOM - limits.maxSlippageBps)) / BPS_DENOM;
        if (minOut < requiredMinOut) {
            revert SlippageExceeded(minOut, requiredMinOut);
        }
    }

    function _executeSwap(bool buyBase, uint256 amountIn, uint256 minOut) internal returns (uint256) {
        IERC20Minimal tokenIn = buyBase ? quoteToken : baseToken;
        uint256 bal = tokenIn.balanceOf(address(this));
        if (bal < amountIn) {
            revert InsufficientVaultBalance(address(tokenIn), amountIn, bal);
        }
        if (!tokenIn.approve(address(dex), amountIn)) revert TransferFailed();
        return dex.swap(buyBase, amountIn, minOut, address(this));
    }
}
