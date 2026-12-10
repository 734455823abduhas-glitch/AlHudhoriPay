package com.example

import android.content.Context
import android.content.ContextWrapper
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.example.data.local.AlHudhoriDatabase
import com.example.data.local.CachedPackageEntity
import com.example.data.model.DefaultCatalogSeed
import com.example.data.model.PaymentMethodCode
import com.example.data.model.PriceRegion
import com.example.data.model.TelecomCode
import com.example.data.model.UserProfile
import com.example.data.model.UserSessionItem
import com.example.ui.auth.resolveDefaultWebClientId
import com.example.ui.screens.BalanceRechargeScreen
import com.example.ui.screens.DepositsScreen
import com.example.ui.screens.ProfileScreen
import com.example.ui.screens.RegisterSetupScreen
import com.example.ui.screens.SplashScreen
import com.example.ui.theme.AlHudhoriTheme
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class ExampleRobolectricTest {

    @get:Rule
    val composeTestRule = createComposeRule()

    @Test
    fun `app_name resource matches Al-Hudhori branding`() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val appName = context.getString(R.string.app_name)
        assertEquals("الحذوري", appName)
    }

    @Test
    fun `room cache stores and retrieves catalog packages offline`() = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val db = Room.inMemoryDatabaseBuilder(context, AlHudhoriDatabase::class.java)
            .allowMainThreadQueries()
            .build()
        try {
            val dao = db.cachedPackageDao()
            dao.upsertAll(DefaultCatalogSeed.packages.map { CachedPackageEntity.fromDomain(it) })
            val loaded = dao.observeAll().first()
            assertEquals(DefaultCatalogSeed.packages.size, loaded.size)
            assertTrue(loaded.any { it.id == "ym_net_weekly" && it.priceSanaaFils == 95000L })
        } finally {
            db.close()
        }
    }

    @Test
    fun `cuj splash screen displays slogan and completes`() {
        var finished = false
        composeTestRule.setContent {
            AlHudhoriTheme {
                SplashScreen(onFinished = { finished = true })
            }
        }
        composeTestRule.onNodeWithText("الحذوري.. شحن ودفع بكل سهولة").assertIsDisplayed()
        composeTestRule.mainClock.advanceTimeBy(1500L)
        composeTestRule.waitForIdle()
        assertTrue(finished)
    }

    @Test
    fun `cuj balance recharge validates phone and forwards quote`() {
        var capturedOp: TelecomCode? = null
        var capturedPhone: String? = null
        var capturedAmount: Double? = null

        composeTestRule.setContent {
            AlHudhoriTheme {
                BalanceRechargeScreen(
                    initialOperator = TelecomCode.YM,
                    priceRegion = PriceRegion.SANAA,
                    onProceedToConfirm = { op, phone, amount ->
                        capturedOp = op
                        capturedPhone = phone
                        capturedAmount = amount
                    },
                    onBack = {}
                )
            }
        }

        composeTestRule.onNodeWithTag("recharge_phone_input").performTextInput("731234567")
        composeTestRule.onNodeWithTag("recharge_amount_input").performTextReplacement("1000")
        composeTestRule.onNodeWithTag("recharge_next_button").performScrollTo().performClick()
        composeTestRule.waitForIdle()

        assertEquals(TelecomCode.YOU, capturedOp)
        assertEquals("731234567", capturedPhone)
        assertEquals(1000.0, capturedAmount ?: 0.0, 0.001)
    }

    @Test
    fun `cuj deposit screen submits Jawali request in under review flow`() {
        var submittedMethod: PaymentMethodCode? = null
        var submittedAmount: Double? = null
        var submittedRef: String? = null

        composeTestRule.setContent {
            AlHudhoriTheme {
                DepositsScreen(
                    deposits = emptyList(),
                    isBusy = false,
                    onSubmitDeposit = { method, amount, ref, _, _ ->
                        submittedMethod = method
                        submittedAmount = amount
                        submittedRef = ref
                    },
                    onOpenDepositDetails = {},
                    onBack = {}
                )
            }
        }

        composeTestRule.onNodeWithTag("deposit_method_JAWALI").performClick()
        composeTestRule.onNodeWithTag("deposit_amount_input").performScrollTo().performTextInput("5000")
        composeTestRule.onNodeWithTag("deposit_ref_input").performScrollTo().performTextInput("JWL-778899")
        composeTestRule.onNodeWithTag("deposit_submit_button").performScrollTo().performClick()
        composeTestRule.waitForIdle()

        assertEquals(PaymentMethodCode.JAWALI, submittedMethod)
        assertEquals(5000.0, submittedAmount ?: 0.0, 0.001)
        assertEquals("JWL-778899", submittedRef)
    }

    @Test
    fun `cuj register setup screen saves Aden region and PIN`() {
        var savedRegion: PriceRegion? = null
        var savedPin: String? = null

        composeTestRule.setContent {
            AlHudhoriTheme {
                RegisterSetupScreen(
                    initialFullName = "أحمد الحذوري",
                    initialPhone = "",
                    initialRegion = PriceRegion.SANAA,
                    isBusy = false,
                    onSave = { _, _, region, pin ->
                        savedRegion = region
                        savedPin = pin
                    }
                )
            }
        }

        composeTestRule.onNodeWithTag("register_phone_input").performTextInput("771234567")
        composeTestRule.onNodeWithTag("region_chip_ADEN").performClick()
        composeTestRule.onNodeWithTag("register_pin_input").performTextInput("4321")
        composeTestRule.onNodeWithTag("register_save_button").performScrollTo().performClick()
        composeTestRule.waitForIdle()

        assertEquals(PriceRegion.ADEN, savedRegion)
        assertEquals("4321", savedPin)
    }

    @Test
    fun `cuj profile screen toggles dark mode`() {
        var toggledDark: Boolean? = null
        composeTestRule.setContent {
            AlHudhoriTheme {
                ProfileScreen(
                    profile = UserProfile(
                        userId = "u1",
                        fullName = "صالح الحذوري",
                        phone = "771234567",
                        email = "saleh@example.com",
                        priceRegion = "SANAA"
                    ),
                    sessions = listOf(
                        UserSessionItem(id = "s1", userId = "u1", deviceName = "Pixel", deviceModel = "Android 15", active = true)
                    ),
                    isDarkTheme = false,
                    backendUrl = "",
                    isBusy = false,
                    onEditProfile = {},
                    onToggleDarkTheme = { toggledDark = it },
                    onRevokeSession = {},
                    onSaveBackendUrl = {},
                    onOpenSupport = {},
                    onOpenFaq = {},
                    onOpenTerms = {},
                    onOpenPrivacy = {},
                    onSignOut = {}
                )
            }
        }

        composeTestRule.onNodeWithTag("dark_mode_switch").performClick()
        composeTestRule.waitForIdle()
        assertEquals(true, toggledDark)
    }

    @Test
    fun `resolveDefaultWebClientId handles present and missing google-services resource safely`() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val resolved = resolveDefaultWebClientId(context)
        assertNotNull(resolved)

        val unconfiguredContext = object : ContextWrapper(context) {
            override fun getPackageName(): String = "com.example.missing.oauth.resources"
        }
        assertNull(resolveDefaultWebClientId(unconfiguredContext))
    }
}
