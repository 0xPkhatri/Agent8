// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IERC20Minimal {
    function decimals() external view returns (uint8);
    function balanceOf(address account) external view returns (uint256);
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
    function approve(address spender, uint256 amount) external returns (bool);
}

/**
 * @title WardAmmDex
 * @notice Constant-product AMM (x * y = k, 0.30% fee) pairing wHBAR (base, 8 decimals) and wUSDC (quote, 6 decimals).
 *         Provides deterministic, verifiable DeFi execution on Hedera Testnet.
 */
contract WardAmmDex {
    uint256 public constant FEE_BPS = 30;
    uint256 public constant BPS_DENOM = 10_000;
    uint256 public constant BASE_SCALE = 1e8;

    address public immutable owner;
    IERC20Minimal public immutable baseToken; // wHBAR (8 decimals)
    IERC20Minimal public immutable quoteToken; // wUSDC (6 decimals)

    uint256 public reserveBase;
    uint256 public reserveQuote;
    uint256 private _locked = 1;

    error OnlyOwner();
    error ReentrantCall();
    error ZeroAmount();
    error ZeroAddress();
    error EmptyPool();
    error SlippageTooHigh(uint256 amountOut, uint256 minOut);
    error TransferFailed();

    event LiquidityAdded(address indexed provider, uint256 baseAmount, uint256 quoteAmount);
    event Swapped(
        address indexed sender,
        address indexed recipient,
        bool buyBase,
        uint256 amountIn,
        uint256 amountOut
    );

    modifier onlyOwner() {
        if (msg.sender != owner) revert OnlyOwner();
        _;
    }

    modifier nonReentrant() {
        if (_locked != 1) revert ReentrantCall();
        _locked = 2;
        _;
        _locked = 1;
    }

    constructor(address _baseToken, address _quoteToken) {
        if (_baseToken == address(0) || _quoteToken == address(0)) revert ZeroAddress();
        owner = msg.sender;
        baseToken = IERC20Minimal(_baseToken);
        quoteToken = IERC20Minimal(_quoteToken);
    }

    function addLiquidity(uint256 baseAmount, uint256 quoteAmount) external onlyOwner nonReentrant {
        if (baseAmount == 0 || quoteAmount == 0) revert ZeroAmount();
        if (!baseToken.transferFrom(msg.sender, address(this), baseAmount)) revert TransferFailed();
        if (!quoteToken.transferFrom(msg.sender, address(this), quoteAmount)) revert TransferFailed();

        reserveBase += baseAmount;
        reserveQuote += quoteAmount;

        emit LiquidityAdded(msg.sender, baseAmount, quoteAmount);
    }

    function getReserves() external view returns (uint256 _reserveBase, uint256 _reserveQuote) {
        return (reserveBase, reserveQuote);
    }

    /**
     * @notice Spot price of 1 full base token (1e8 wHBAR) denominated in 6-decimal quote units (wUSDC).
     */
    function spotPriceUsd6() public view returns (uint256) {
        if (reserveBase == 0 || reserveQuote == 0) revert EmptyPool();
        return (reserveQuote * BASE_SCALE) / reserveBase;
    }

    /**
     * @notice Constant-product swap output preview after 0.30% pool fee.
     * @param buyBase true = swap quote (wUSDC) -> base (wHBAR); false = swap base (wHBAR) -> quote (wUSDC).
     */
    function getAmountOut(bool buyBase, uint256 amountIn) public view returns (uint256 amountOut) {
        if (amountIn == 0) revert ZeroAmount();
        if (reserveBase == 0 || reserveQuote == 0) revert EmptyPool();

        (uint256 resIn, uint256 resOut) = buyBase
            ? (reserveQuote, reserveBase)
            : (reserveBase, reserveQuote);

        uint256 amountInWithFee = amountIn * (BPS_DENOM - FEE_BPS);
        uint256 numerator = amountInWithFee * resOut;
        uint256 denominator = (resIn * BPS_DENOM) + amountInWithFee;
        amountOut = numerator / denominator;
    }

    /**
     * @notice Executes a token swap through the constant-product pool.
     */
    function swap(
        bool buyBase,
        uint256 amountIn,
        uint256 minOut,
        address recipient
    ) external nonReentrant returns (uint256 amountOut) {
        if (amountIn == 0) revert ZeroAmount();
        if (recipient == address(0)) revert ZeroAddress();

        amountOut = getAmountOut(buyBase, amountIn);
        if (amountOut == 0 || amountOut < minOut) revert SlippageTooHigh(amountOut, minOut);

        IERC20Minimal tokenIn = buyBase ? quoteToken : baseToken;
        IERC20Minimal tokenOut = buyBase ? baseToken : quoteToken;

        if (!tokenIn.transferFrom(msg.sender, address(this), amountIn)) revert TransferFailed();

        if (buyBase) {
            reserveQuote += amountIn;
            reserveBase -= amountOut;
        } else {
            reserveBase += amountIn;
            reserveQuote -= amountOut;
        }

        if (!tokenOut.transfer(recipient, amountOut)) revert TransferFailed();

        emit Swapped(msg.sender, recipient, buyBase, amountIn, amountOut);
    }
}
