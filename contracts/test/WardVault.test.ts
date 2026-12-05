import { expect } from "chai";
import { ethers } from "hardhat";
import { time } from "@nomicfoundation/hardhat-network-helpers";

describe("WardVault — Wall 2 Guardrails & Rogue-Key Security Suite", function () {
  const BASE_DEC = 8;
  const QUOTE_DEC = 6;
  const toBase = (n: string) => ethers.parseUnits(n, BASE_DEC);
  const toQuote = (n: string) => ethers.parseUnits(n, QUOTE_DEC);
  const AUDIT_HASH = ethers.keccak256(ethers.toUtf8Bytes("hcs-seq-1-quote-verified"));

  async function deployVaultFixture() {
    const [owner, agent1, agent2, attacker] = await ethers.getSigners();

    const TestToken = await ethers.getContractFactory("TestToken");
    const wHbar = await TestToken.deploy("Wrapped HBAR", "wHBAR", BASE_DEC);
    const wUsdc = await TestToken.deploy("Wrapped USDC", "wUSDC", QUOTE_DEC);

    const WardAmmDex = await ethers.getContractFactory("WardAmmDex");
    const dex = await WardAmmDex.deploy(await wHbar.getAddress(), await wUsdc.getAddress());

    // Deep pool at $0.20/wHBAR: 500,000 wHBAR & 100,000 wUSDC (low price impact for demo trades)
    await wHbar.mint(owner.address, toBase("500000"));
    await wUsdc.mint(owner.address, toQuote("100000"));
    await wHbar.approve(await dex.getAddress(), toBase("500000"));
    await wUsdc.approve(await dex.getAddress(), toQuote("100000"));
    await dex.addLiquidity(toBase("500000"), toQuote("100000"));

    const WardVault = await ethers.getContractFactory("WardVault");
    const vault = await WardVault.deploy(await dex.getAddress());

    // Fund vault with 500 wUSDC and 2,500 wHBAR
    await wUsdc.mint(await vault.getAddress(), toQuote("500"));
    await wHbar.mint(await vault.getAddress(), toBase("2500"));

    return { owner, agent1, agent2, attacker, wHbar, wUsdc, dex, vault };
  }

  async function deployConfiguredFixture() {
    const fx = await deployVaultFixture();
    // Limits: maxTrade=$50, autoApprove=$25, maxDaily=$60, cooldown=60s, maxSlippage=200 bps (2%)
    await fx.vault.setLimits(toQuote("50"), toQuote("25"), toQuote("60"), 60, 200);
    await fx.vault.addAgent(fx.agent1.address);
    return fx;
  }

  it("starts fail-closed (all zero limits) and rejects trades before configuration", async function () {
    const { vault, agent1 } = await deployVaultFixture();
    await vault.addAgent(agent1.address);

    await expect(
      vault.connect(agent1).executeTrade(true, toQuote("10"), toBase("49"), AUDIT_HASH, "Routine buy"),
    ).to.be.revertedWithCustomError(vault, "VaultNotConfigured");
  });

  it("allows routine autonomous trade <= autoApproveUsd and records daily spend", async function () {
    const { vault, dex, agent1, wHbar, wUsdc } = await deployConfiguredFixture();
    const amountIn = toQuote("15"); // $15 <= $25 autoApprove
    const expectedOut = await dex.getAmountOut(true, amountIn);
    const minOut = (expectedOut * 9950n) / 10000n;

    const beforeHbar = await wHbar.balanceOf(await vault.getAddress());
    const beforeUsdc = await wUsdc.balanceOf(await vault.getAddress());

    await expect(
      vault.connect(agent1).executeTrade(true, amountIn, minOut, AUDIT_HASH, "Low-vol dip buy"),
    )
      .to.emit(vault, "TradeExecuted")
      .withArgs(agent1.address, true, amountIn, expectedOut, amountIn, AUDIT_HASH, "Low-vol dip buy");

    expect(await wUsdc.balanceOf(await vault.getAddress())).to.equal(beforeUsdc - amountIn);
    expect(await wHbar.balanceOf(await vault.getAddress())).to.equal(beforeHbar + expectedOut);
    expect(await vault.getSpentTodayUsd()).to.equal(amountIn);
  });

  it("enforces Review-Before-Settle for large trades (> autoApproveUsd) via propose + owner approve/cancel", async function () {
    const { vault, dex, owner, agent1 } = await deployConfiguredFixture();
    const largeIn = toQuote("45"); // $45 > $25 autoApprove, <= $50 maxTrade
    const expectedOut = await dex.getAmountOut(true, largeIn);
    const minOut = (expectedOut * 9950n) / 10000n;

    // Direct executeTrade MUST revert with ExceedsAutoApprove
    await expect(
      vault.connect(agent1).executeTrade(true, largeIn, minOut, AUDIT_HASH, "Large rebalance"),
    ).to.be.revertedWithCustomError(vault, "ExceedsAutoApprove");

    // proposeTrade succeeds and queues PENDING proposal #0
    await expect(
      vault.connect(agent1).proposeTrade(true, largeIn, minOut, AUDIT_HASH, "Large rebalance"),
    ).to.emit(vault, "TradeProposed");

    // Agent CANNOT approve its own proposal
    await expect(vault.connect(agent1).approveProposal(0)).to.be.revertedWithCustomError(
      vault,
      "OnlyOwner",
    );

    // Owner approves and settles proposal #0
    await expect(vault.connect(owner).approveProposal(0))
      .to.emit(vault, "ProposalApproved")
      .withArgs(0, owner.address);

    const p0 = await vault.getProposal(0);
    expect(p0.status).to.equal(2); // EXECUTED

    // Proposal #1 can be cancelled by owner
    await vault.connect(agent1).proposeTrade(true, toQuote("30"), toBase("148"), AUDIT_HASH, "Cancel me");
    await expect(vault.connect(owner).cancelProposal(1))
      .to.emit(vault, "ProposalCancelled")
      .withArgs(1, owner.address);
    expect((await vault.getProposal(1)).status).to.equal(3); // CANCELLED
  });

  it("ROGUE KEY ATTACKS: blocks drain, limit tampering, pause bypass, cooldown spam, daily cap & slippage", async function () {
    const { vault, dex, owner, agent1, attacker, wUsdc } = await deployConfiguredFixture();

    // 1. Rogue agent attempts direct withdrawal to attacker -> OnlyOwner revert
    await expect(
      vault.connect(agent1).withdraw(await wUsdc.getAddress(), toQuote("100"), attacker.address),
    ).to.be.revertedWithCustomError(vault, "OnlyOwner");

    // 2. Rogue agent attempts to raise its own limits -> OnlyOwner revert
    await expect(
      vault.connect(agent1).setLimits(toQuote("10000"), toQuote("10000"), toQuote("10000"), 0, 5000),
    ).to.be.revertedWithCustomError(vault, "OnlyOwner");

    // 3. Rogue agent attempts to set minOut = 0 (sandwich/slippage attack) -> SlippageExceeded revert
    await expect(
      vault.connect(agent1).executeTrade(true, toQuote("10"), 0n, AUDIT_HASH, "Zero minOut"),
    ).to.be.revertedWithCustomError(vault, "SlippageExceeded");

    // 4. Rogue agent attempts trade over maxTradeUsd ($55 > $50) -> ExceedsMaxTrade revert
    await expect(
      vault.connect(agent1).proposeTrade(true, toQuote("55"), toBase("270"), AUDIT_HASH, "Over max"),
    ).to.be.revertedWithCustomError(vault, "ExceedsMaxTrade");

    // 5. Cooldown spam test: execute 1 valid $25 trade, immediate second trade reverts with CooldownActive
    const out1 = await dex.getAmountOut(true, toQuote("25"));
    await vault.connect(agent1).executeTrade(true, toQuote("25"), (out1 * 9950n) / 10000n, AUDIT_HASH, "Trade 1");

    const out2 = await dex.getAmountOut(true, toQuote("25"));
    await expect(
      vault.connect(agent1).executeTrade(true, toQuote("25"), (out2 * 9950n) / 10000n, AUDIT_HASH, "Spam"),
    ).to.be.revertedWithCustomError(vault, "CooldownActive");

    // 6. Advance past cooldown, execute second $25 trade (spentToday = $50), third $15 trade breaches $60 daily cap
    await time.increase(61);
    const out2b = await dex.getAmountOut(true, toQuote("25"));
    await vault.connect(agent1).executeTrade(true, toQuote("25"), (out2b * 9950n) / 10000n, AUDIT_HASH, "Trade 2");

    await time.increase(61);
    const out3 = await dex.getAmountOut(true, toQuote("15"));
    await expect(
      vault.connect(agent1).executeTrade(true, toQuote("15"), (out3 * 9950n) / 10000n, AUDIT_HASH, "Over daily"),
    ).to.be.revertedWithCustomError(vault, "ExceedsDailyLimit");

    // 7. Pause kill-switch blocks trades; rogue agent cannot unpause
    await vault.connect(owner).setPaused(true);
    await expect(vault.connect(agent1).setPaused(false)).to.be.revertedWithCustomError(vault, "OnlyOwner");
    await time.increase(86401); // next UTC day resets daily spend
    await expect(
      vault.connect(agent1).executeTrade(true, toQuote("5"), toBase("24"), AUDIT_HASH, "While paused"),
    ).to.be.revertedWithCustomError(vault, "VaultPaused");
  });

  it("enforces irreversible quarantine on compromised agent and allows clean Gen-2 rotation", async function () {
    const { vault, dex, owner, agent1, agent2 } = await deployConfiguredFixture();

    await expect(vault.connect(owner).quarantineAgent(agent1.address, "Rogue drain attempt"))
      .to.emit(vault, "AgentQuarantined")
      .withArgs(agent1.address, "Rogue drain attempt");

    // Quarantined agent1 cannot trade
    await expect(
      vault.connect(agent1).executeTrade(true, toQuote("5"), toBase("24"), AUDIT_HASH, "After quarantine"),
    ).to.be.revertedWithCustomError(vault, "NotActiveAgent");

    // Cannot re-add quarantined agent1
    await expect(vault.connect(owner).addAgent(agent1.address)).to.be.revertedWithCustomError(
      vault,
      "AgentAlreadyQuarantined",
    );

    // Owner spawns clean Gen-2 agent2, which trades successfully
    await vault.connect(owner).addAgent(agent2.address);
    const out = await dex.getAmountOut(true, toQuote("10"));
    await expect(
      vault.connect(agent2).executeTrade(true, toQuote("10"), (out * 9950n) / 10000n, AUDIT_HASH, "Gen-2 active"),
    ).to.emit(vault, "TradeExecuted");

    const [agents, active, quarantined] = await vault.getAgents();
    expect(agents).to.deep.equal([agent1.address, agent2.address]);
    expect(active).to.deep.equal([false, true]);
    expect(quarantined).to.deep.equal([true, false]);
  });

  it("supports selling base -> quote (wHBAR -> wUSDC) and blocks approving a quarantined agent proposal", async function () {
    const { vault, dex, owner, agent1, wHbar, wUsdc } = await deployConfiguredFixture();

    // Sell 100 wHBAR ($20 <= $25 autoApprove) -> wUSDC
    const sellBaseIn = toBase("100");
    const expectedUsdcOut = await dex.getAmountOut(false, sellBaseIn);
    const minUsdcOut = (expectedUsdcOut * 9950n) / 10000n;

    const beforeUsdc = await wUsdc.balanceOf(await vault.getAddress());
    const beforeHbar = await wHbar.balanceOf(await vault.getAddress());

    await expect(
      vault.connect(agent1).executeTrade(false, sellBaseIn, minUsdcOut, AUDIT_HASH, "Take profit sell"),
    ).to.emit(vault, "TradeExecuted");

    expect(await wHbar.balanceOf(await vault.getAddress())).to.equal(beforeHbar - sellBaseIn);
    expect(await wUsdc.balanceOf(await vault.getAddress())).to.equal(beforeUsdc + expectedUsdcOut);

    // Agent1 proposes large trade, then gets quarantined -> approveProposal must revert
    const largeSellIn = toBase("200"); // ~$40
    const expectedLargeOut = await dex.getAmountOut(false, largeSellIn);
    await vault
      .connect(agent1)
      .proposeTrade(false, largeSellIn, (expectedLargeOut * 9950n) / 10000n, AUDIT_HASH, "Pending before quarantine");

    await vault.connect(owner).quarantineAgent(agent1.address, "Compromised before approval");
    await expect(vault.connect(owner).approveProposal(0)).to.be.revertedWithCustomError(
      vault,
      "AgentAlreadyQuarantined",
    );
  });

  it("allows owner to withdraw funds cleanly", async function () {
    const { vault, owner, wUsdc } = await deployConfiguredFixture();
    const before = await wUsdc.balanceOf(owner.address);
    await vault.connect(owner).withdraw(await wUsdc.getAddress(), toQuote("50"), owner.address);
    expect(await wUsdc.balanceOf(owner.address)).to.equal(before + toQuote("50"));
  });
});
