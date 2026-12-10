package com.example.data.model

import androidx.annotation.Keep
import androidx.compose.ui.graphics.Color
import com.example.ui.theme.SabaFonBlue
import com.example.ui.theme.YTelecomPurple
import com.example.ui.theme.YemenMobileRed
import com.example.ui.theme.YouYellow
import com.google.firebase.Timestamp
import com.google.firebase.firestore.DocumentId
import com.google.firebase.firestore.IgnoreExtraProperties
import com.google.firebase.firestore.ServerTimestamp
import java.security.MessageDigest
import java.text.NumberFormat
import java.util.Locale

enum class TelecomCode(
    val code: String,
    val nameAr: String,
    val nameEn: String,
    val prefixes: List<String>,
    val brandColor: Color,
    val connectorNoteAr: String
) {
    YM("YM", "يمن موبايل", "Yemen Mobile", listOf("77", "78"), YemenMobileRed, "موصل يمن موبايل — وضع الاختبار التجريبي (يتطلب ربط الحساب التجاري الرسمي للتشغيل المباشر)"),
    YOU("YOU", "YOU (يو)", "YOU Yemen", listOf("73"), YouYellow, "موصل YOU — وضع الاختبار التجريبي (يتطلب اعتماد API الرسمي)"),
    SABAFON("SABAFON", "سبأفون", "SabaFon", listOf("71"), SabaFonBlue, "موصل سبأفون — وضع الاختبار التجريبي (يتطلب ربط موزع معتمد أو API رسمي)"),
    Y("Y", "واي (Y)", "Y Telecom", listOf("70"), YTelecomPurple, "موصل واي — وضع الاختبار التجريبي (يتطلب تفعيل قناة الشحن الرسمية)");

    companion object {
        fun fromCode(raw: String): TelecomCode =
            entries.firstOrNull { it.code == raw } ?: YM
    }
}

enum class ServiceCategory(val code: String, val labelAr: String) {
    BALANCE("BALANCE", "شحن رصيد"),
    INTERNET("INTERNET", "باقات الإنترنت"),
    CALLS("CALLS", "باقات المكالمات");

    companion object {
        fun fromCode(raw: String): ServiceCategory =
            entries.firstOrNull { it.code == raw } ?: BALANCE
    }
}

enum class PackagePeriod(val code: String, val labelAr: String) {
    INSTANT("INSTANT", "فوري"),
    DAILY("DAILY", "يومية"),
    WEEKLY("WEEKLY", "أسبوعية"),
    MONTHLY("MONTHLY", "شهرية"),
    FEATURED("FEATURED", "مميزة");

    companion object {
        fun fromCode(raw: String): PackagePeriod =
            entries.firstOrNull { it.code == raw } ?: DAILY
    }
}

enum class PriceRegion(val code: String, val labelAr: String) {
    SANAA("SANAA", "قائمة أسعار صنعاء"),
    ADEN("ADEN", "قائمة أسعار عدن");

    companion object {
        fun fromCode(raw: String): PriceRegion =
            entries.firstOrNull { it.code == raw } ?: SANAA
    }
}

enum class PaymentMethodCode(
    val code: String,
    val nameAr: String,
    val holderName: String,
    val accountNumber: String,
    val instructionsAr: String,
    val supportsWebhook: Boolean
) {
    JAWALI("JAWALI", "جوالي", "مؤسسة الحذوري للخدمات المالية", "770001001 (حساب المحفظة المعتمد)", "حوّل المبلغ عبر تطبيق جوالي ثم أدخل رقم العملية المرجعي وأرفق صورة إشعار التحويل.", true),
    JEEB("JEEB", "جيب", "مؤسسة الحذوري للخدمات المالية", "770002002 (محفظة جيب المعتمدة)", "قم بالتحويل عبر محفظة جيب وأدخل رقم الحوالة بدقة للمراجعة المالية.", true),
    ONECASH("ONECASH", "ون كاش", "مؤسسة الحذوري للخدمات المالية", "770003003 (محفظة ون كاش)", "أرسل المبلغ عبر ون كاش ثم أدخل رقم العملية وصورة الإشعار.", true),
    MOBILE_MONEY("MOBILE_MONEY", "موبايل موني", "مؤسسة الحذوري للخدمات المالية", "770004004 (محفظة موبايل موني)", "حوّل عبر موبايل موني وأرفق مرجع الحوالة. الإيداع يُعتمد بعد التحقق الفعلي فقط.", false),
    KURAIMI("KURAIMI", "بنك الكريمي", "شركة الحذوري للتجارة والخدمات", "3000123456 (حساب الكريمي جوال/حاسب)", "قم بالتحويل عبر الكريمي جوال أو الإيداع النقدي وأرفق رقم السند وصورة الإشعار.", true);

    companion object {
        fun fromCode(raw: String): PaymentMethodCode =
            entries.firstOrNull { it.code == raw } ?: KURAIMI
    }
}

enum class OrderStatus(val code: String, val labelAr: String) {
    NEW("NEW", "جديدة"),
    PROCESSING("PROCESSING", "قيد التنفيذ"),
    SUCCESS("SUCCESS", "ناجحة"),
    FAILED("FAILED", "فاشلة"),
    PENDING("PENDING", "معلقة"),
    SETTLING("SETTLING", "قيد التسوية"),
    REFUNDED("REFUNDED", "مستردة");

    companion object {
        fun fromCode(raw: String): OrderStatus =
            entries.firstOrNull { it.code == raw } ?: NEW
    }
}

enum class DepositStatus(val code: String, val labelAr: String) {
    UNDER_REVIEW("UNDER_REVIEW", "قيد المراجعة"),
    APPROVED("APPROVED", "معتمد"),
    REJECTED("REJECTED", "مرفوض");

    companion object {
        fun fromCode(raw: String): DepositStatus =
            entries.firstOrNull { it.code == raw } ?: UNDER_REVIEW
    }
}

// --- Firestore & Domain Data Classes (All defaults, @Keep, @IgnoreExtraProperties, no is-prefix Booleans) ---

@Keep
@IgnoreExtraProperties
data class UserProfile(
    @DocumentId val id: String = "",
    val userId: String = "",
    val fullName: String = "",
    val phone: String = "",
    val email: String = "",
    val priceRegion: String = PriceRegion.SANAA.code,
    val accountStatus: String = "ACTIVE",
    val phoneVerified: Boolean = false,
    val pinConfigured: Boolean = false,
    val pinHash: String = "",
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class WalletSnapshot(
    @DocumentId val id: String = "",
    val userId: String = "",
    val currency: String = "YER",
    val availableFils: Long = 0L,
    val heldFils: Long = 0L,
    val totalDepositedFils: Long = 0L,
    val totalSpentFils: Long = 0L,
    val totalRefundedFils: Long = 0L,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class LedgerEntryItem(
    @DocumentId val id: String = "",
    val userId: String = "",
    val referenceNo: String = "",
    val txType: String = "",
    val entrySide: String = "CREDIT",
    val amountFils: Long = 0L,
    val descriptionAr: String = "",
    @ServerTimestamp val createdAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class DepositRequestItem(
    @DocumentId val id: String = "",
    val userId: String = "",
    val referenceNo: String = "",
    val methodCode: String = PaymentMethodCode.KURAIMI.code,
    val amountFils: Long = 0L,
    val providerTxnRef: String = "",
    val receiptUri: String? = null,
    val senderNote: String? = null,
    val status: String = DepositStatus.UNDER_REVIEW.code,
    val verifiedBankRef: String? = null,
    val rejectionReason: String? = null,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class RechargeOrderItem(
    @DocumentId val id: String = "",
    val userId: String = "",
    val referenceNo: String = "",
    val idempotencyKey: String = "",
    val operatorCode: String = TelecomCode.YM.code,
    val packageId: String? = null,
    val serviceCategory: String = ServiceCategory.BALANCE.code,
    val targetPhone: String = "",
    val priceRegion: String = PriceRegion.SANAA.code,
    val sellPriceFils: Long = 0L,
    val commissionFils: Long = 0L,
    val discountFils: Long = 0L,
    val totalChargedFils: Long = 0L,
    val status: String = OrderStatus.NEW.code,
    val failureReason: String? = null,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class AppNotificationItem(
    @DocumentId val id: String = "",
    val userId: String = "",
    val titleAr: String = "",
    val bodyAr: String = "",
    val category: String = "SYSTEM",
    val read: Boolean = false,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class UserSessionItem(
    @DocumentId val id: String = "",
    val userId: String = "",
    val deviceName: String = "",
    val deviceModel: String = "",
    val active: Boolean = true,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class SupportTicketItem(
    @DocumentId val id: String = "",
    val userId: String = "",
    val subjectAr: String = "",
    val messageAr: String = "",
    val status: String = "OPEN",
    val adminReply: String? = null,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class CatalogPackageItem(
    @DocumentId val id: String = "",
    val operatorCode: String = TelecomCode.YM.code,
    val category: String = ServiceCategory.INTERNET.code,
    val period: String = PackagePeriod.WEEKLY.code,
    val nameAr: String = "",
    val descriptionAr: String = "",
    val quotaLabel: String = "",
    val validityLabel: String = "",
    val priceSanaaFils: Long = 0L,
    val priceAdenFils: Long = 0L,
    val commissionFils: Long = 0L,
    val discountFils: Long = 0L,
    val featured: Boolean = false,
    val enabled: Boolean = true,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

// --- Financial & Telecom Validation Utilities ---

object CurrencyFormatter {
    fun formatYerFromFils(fils: Long): String {
        val yer = fils / 100.0
        val fmt = NumberFormat.getNumberInstance(Locale.US).apply {
            minimumFractionDigits = if (fils % 100L == 0L) 0 else 2
            maximumFractionDigits = 2
        }
        return "${fmt.format(yer)} ر.ي"
    }

    fun yerToFils(yerAmount: Double): Long = Math.round(yerAmount * 100.0)
}

data class PhoneValidationResult(
    val valid: Boolean,
    val normalized: String,
    val detectedOperator: TelecomCode?,
    val errorMessageAr: String?
)

object YemeniPhoneValidator {
    fun validate(rawPhone: String, expectedOperator: TelecomCode? = null): PhoneValidationResult {
        val cleaned = rawPhone.replace(Regex("[\\s\\-+]"), "").removePrefix("967")
        if (!Regex("^7[01378]\\d{7}$").matches(cleaned)) {
            return PhoneValidationResult(
                valid = false,
                normalized = cleaned,
                detectedOperator = null,
                errorMessageAr = "رقم الهاتف اليمني يجب أن يتكون من 9 أرقام ويبدأ بـ 77 أو 78 أو 73 أو 71 أو 70"
            )
        }
        val prefix = cleaned.substring(0, 2)
        val detected = when (prefix) {
            "77", "78" -> TelecomCode.YM
            "73" -> TelecomCode.YOU
            "71" -> TelecomCode.SABAFON
            "70" -> TelecomCode.Y
            else -> null
        }
        if (expectedOperator != null && detected != null && detected != expectedOperator) {
            return PhoneValidationResult(
                valid = false,
                normalized = cleaned,
                detectedOperator = detected,
                errorMessageAr = "الرقم $cleaned يتبع شبكة ${detected.nameAr} وليس ${expectedOperator.nameAr}"
            )
        }
        return PhoneValidationResult(valid = true, normalized = cleaned, detectedOperator = detected, errorMessageAr = null)
    }
}

data class OrderQuote(
    val sellPriceFils: Long,
    val commissionFils: Long,
    val discountFils: Long,
    val totalChargedFils: Long,
    val priceRegion: PriceRegion
)

object PricingCalculator {
    fun quoteTopUp(amountYer: Double, region: PriceRegion): OrderQuote {
        val sellFils = CurrencyFormatter.yerToFils(amountYer)
        val commissionFils = maxOf(1000L, Math.round(sellFils * 0.015))
        return OrderQuote(
            sellPriceFils = sellFils,
            commissionFils = commissionFils,
            discountFils = 0L,
            totalChargedFils = sellFils + commissionFils,
            priceRegion = region
        )
    }

    fun quotePackage(pkg: CatalogPackageItem, region: PriceRegion): OrderQuote {
        val sellFils = if (region == PriceRegion.ADEN) pkg.priceAdenFils else pkg.priceSanaaFils
        val total = maxOf(100L, sellFils - pkg.discountFils + pkg.commissionFils)
        return OrderQuote(
            sellPriceFils = sellFils,
            commissionFils = pkg.commissionFils,
            discountFils = pkg.discountFils,
            totalChargedFils = total,
            priceRegion = region
        )
    }
}

object PinHasher {
    fun hashPin(pin: String, salt: String): String {
        val digest = MessageDigest.getInstance("SHA-256")
            .digest("$salt:$pin".toByteArray(Charsets.UTF_8))
        return digest.joinToString("") { "%02x".format(it) }
    }
}

object DefaultCatalogSeed {
    val packages: List<CatalogPackageItem> = listOf(
        CatalogPackageItem("ym_net_daily", "YM", "INTERNET", "DAILY", "باقة يمن موبايل اليومية 500 ميجا", "إنترنت 4G يومي سريع", "500 MB", "24 ساعة", 30000, 60000, 1000, 0, false, true),
        CatalogPackageItem("ym_net_weekly", "YM", "INTERNET", "WEEKLY", "باقة يمن موبايل الأسبوعية 2 جيجا", "تصفح أسبوعي شامل", "2 GB", "7 أيام", 95000, 190000, 2000, 0, true, true),
        CatalogPackageItem("ym_net_monthly", "YM", "INTERNET", "MONTHLY", "باقة مزايا الشهرية 8 جيجا + دقائق", "إنترنت شهري + مكالمات داخل الشبكة", "8 GB + 300 دقيقة", "30 يوم", 260000, 520000, 5000, 5000, true, true),
        CatalogPackageItem("ym_calls_monthly", "YM", "CALLS", "MONTHLY", "باقة المكالمات الشهرية يمن موبايل", "600 دقيقة داخل الشبكة + 60 رسالة", "600 دقيقة", "30 يوم", 150000, 300000, 3000, 0, false, true),
        CatalogPackageItem("you_net_daily", "YOU", "INTERNET", "DAILY", "باقة YOU اليومية 400 ميجا", "باقة يومية سريعة", "400 MB", "24 ساعة", 28000, 55000, 800, 0, false, true),
        CatalogPackageItem("you_net_monthly", "YOU", "INTERNET", "MONTHLY", "باقة YOU الشهرية 6 جيجا", "إنترنت شهري مفتوح السرعة", "6 GB", "30 يوم", 220000, 440000, 4000, 0, true, true),
        CatalogPackageItem("you_calls_weekly", "YOU", "CALLS", "WEEKLY", "باقة مكالمات YOU الأسبوعية", "250 دقيقة لجميع الشبكات المحلية", "250 دقيقة", "7 أيام", 80000, 160000, 1500, 0, false, true),
        CatalogPackageItem("sabafon_net_weekly", "SABAFON", "INTERNET", "WEEKLY", "باقة سبأفون الأسبوعية 1.5 جيجا", "تصفح وتواصل اجتماعي", "1.5 GB", "7 أيام", 85000, 170000, 1500, 0, false, true),
        CatalogPackageItem("sabafon_featured", "SABAFON", "INTERNET", "FEATURED", "عرض سبأفون المميز 10 جيجا", "أقوى باقة إنترنت شهرية مميزة", "10 GB", "30 يوم", 310000, 610000, 6000, 10000, true, true),
        CatalogPackageItem("sabafon_calls_daily", "SABAFON", "CALLS", "DAILY", "باقة مكالمات سبأفون اليومية", "80 دقيقة داخل الشبكة", "80 دقيقة", "24 ساعة", 25000, 50000, 700, 0, false, true),
        CatalogPackageItem("y_net_weekly", "Y", "INTERNET", "WEEKLY", "باقة Y الأسبوعية 1 جيجا", "إنترنت أسبوعي اقتصادي", "1 GB", "7 أيام", 60000, 120000, 1000, 0, false, true),
        CatalogPackageItem("y_calls_monthly", "Y", "CALLS", "MONTHLY", "باقة مكالمات Y الشهرية", "400 دقيقة اتصال محلي", "400 دقيقة", "30 يوم", 120000, 240000, 2500, 0, false, true)
    )
}
