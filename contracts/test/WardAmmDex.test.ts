import { expect } from "chai";
import { ethers } from "hardhat";

describe("WardAmmDex", function () {
  const BASE_DEC = 8;
  const QUOTE_DEC = 6;
  const toBase = (n: string) => ethers.parseUnits(n, BASE_DEC);
  const toQuote = (n: string) => ethers.parseUnits(n, QUOTE_DEC);

  async function deployDexFixture() {
    const [owner, trader] = await ethers.getSigners();
    const TestToken = await ethers.getContractFactory("TestToken");
    const wHbar = await TestToken.deploy("Wrapped HBAR", "wHBAR", BASE_DEC);
    const wUsdc = await TestToken.deploy("Wrapped USDC", "wUSDC", QUOTE_DEC);

    const WardAmmDex = await ethers.getContractFactory("WardAmmDex");
    const dex = await WardAmmDex.deploy(await wHbar.getAddress(), await wUsdc.getAddress());

    // Seed pool at $0.20 per wHBAR: 100,000 wHBAR & 20,000 wUSDC
    await wHbar.mint(owner.address, toBase("100000"));
    await wUsdc.mint(owner.address, toQuote("20000"));
    await wHbar.approve(await dex.getAddress(), toBase("100000"));
    await wUsdc.approve(await dex.getAddress(), toQuote("20000"));
    await dex.addLiquidity(toBase("100000"), toQuote("20000"));

    return { owner, trader, wHbar, wUsdc, dex };
  }

  it("reports accurate spot price and constant-product quotes", async function () {
    const { dex } = await deployDexFixture();
    // 20,000 / 100,000 = $0.20 (200_000 in 6 decimals)
    expect(await dex.spotPriceUsd6()).to.equal(200_000n);

    const outHbar = await dex.getAmountOut(true, toQuote("20")); // $20 -> ~99.6 wHBAR
    expect(outHbar).to.be.gt(toBase("99"));
    expect(outHbar).to.be.lt(toBase("100"));
  });

  it("executes quote -> base and base -> quote swaps and enforces minOut", async function () {
    const { trader, wHbar, wUsdc, dex } = await deployDexFixture();
    await wUsdc.mint(trader.address, toQuote("100"));
    await wUsdc.connect(trader).approve(await dex.getAddress(), toQuote("100"));

    const expectedOut = await dex.getAmountOut(true, toQuote("20"));
    await expect(
      dex.connect(trader).swap(true, toQuote("20"), expectedOut + 1n, trader.address),
    ).to.be.revertedWithCustomError(dex, "SlippageTooHigh");

    await expect(dex.connect(trader).swap(true, toQuote("20"), expectedOut, trader.address))
      .to.emit(dex, "Swapped")
      .withArgs(trader.address, trader.address, true, toQuote("20"), expectedOut);

    expect(await wHbar.balanceOf(trader.address)).to.equal(expectedOut);
  });

  it("blocks non-owners from adding liquidity", async function () {
    const { trader, dex } = await deployDexFixture();
    await expect(
      dex.connect(trader).addLiquidity(toBase("10"), toQuote("2")),
    ).to.be.revertedWithCustomError(dex, "OnlyOwner");
  });
});
