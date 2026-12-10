package com.example

import com.example.data.model.CurrencyFormatter
import com.example.data.model.DefaultCatalogSeed
import com.example.data.model.PinHasher
import com.example.data.model.PriceRegion
import com.example.data.model.PricingCalculator
import com.example.data.model.TelecomCode
import com.example.data.model.YemeniPhoneValidator
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class AlHudhoriDomainUnitTest {

    @Test
    fun `validates all four Yemeni operators and normalizes 967 prefix`() {
        val ym = YemeniPhoneValidator.validate("+967 77 123 4567")
        assertTrue(ym.valid)
        assertEquals("771234567", ym.normalized)
        assertEquals(TelecomCode.YM, ym.detectedOperator)

        val ym78 = YemeniPhoneValidator.validate("781234567", TelecomCode.YM)
        assertTrue(ym78.valid)

        val you = YemeniPhoneValidator.validate("731234567", TelecomCode.YOU)
        assertTrue(you.valid)

        val sabafon = YemeniPhoneValidator.validate("711234567", TelecomCode.SABAFON)
        assertTrue(sabafon.valid)

        val yTelecom = YemeniPhoneValidator.validate("701234567", TelecomCode.Y)
        assertTrue(yTelecom.valid)
    }

    @Test
    fun `rejects invalid prefixes and operator mismatches`() {
        val badLen = YemeniPhoneValidator.validate("77123")
        assertFalse(badLen.valid)

        val badPrefix = YemeniPhoneValidator.validate("751234567")
        assertFalse(badPrefix.valid)

        val mismatch = YemeniPhoneValidator.validate("771234567", TelecomCode.SABAFON)
        assertFalse(mismatch.valid)
        assertTrue(mismatch.errorMessageAr!!.contains("يمن موبايل"))
    }

    @Test
    fun `computes Sanaa vs Aden pricing quotes and currency formatting accurately`() {
        val weekly = DefaultCatalogSeed.packages.first { it.id == "ym_net_weekly" }
        val sanaaQuote = PricingCalculator.quotePackage(weekly, PriceRegion.SANAA)
        val adenQuote = PricingCalculator.quotePackage(weekly, PriceRegion.ADEN)

        assertEquals(95000L, sanaaQuote.sellPriceFils)
        assertEquals(97000L, sanaaQuote.totalChargedFils)
        assertEquals(190000L, adenQuote.sellPriceFils)
        assertEquals(192000L, adenQuote.totalChargedFils)

        val topUp = PricingCalculator.quoteTopUp(500.0, PriceRegion.SANAA)
        assertEquals(50000L, topUp.sellPriceFils)
        assertEquals(1000L, topUp.commissionFils)
        assertEquals(51000L, topUp.totalChargedFils)

        assertEquals("970 ر.ي", CurrencyFormatter.formatYerFromFils(97000L))
    }

    @Test
    fun `hashes transaction PIN with per-user salt`() {
        val h1 = PinHasher.hashPin("4829", "uid-1")
        val h2 = PinHasher.hashPin("4829", "uid-1")
        val h3 = PinHasher.hashPin("4829", "uid-2")
        assertEquals(64, h1.length)
        assertEquals(h1, h2)
        assertNotEquals(h1, h3)
    }
}
