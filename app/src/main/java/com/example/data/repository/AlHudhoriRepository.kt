package com.example.data.repository

import android.content.Context
import android.os.Build
import com.example.R
import com.example.data.local.CachedPackageDao
import com.example.data.local.CachedPackageEntity
import com.example.data.model.AppNotificationItem
import com.example.data.model.CatalogPackageItem
import com.example.data.model.DefaultCatalogSeed
import com.example.data.model.DepositRequestItem
import com.example.data.model.DepositStatus
import com.example.data.model.LedgerEntryItem
import com.example.data.model.OrderStatus
import com.example.data.model.PaymentMethodCode
import com.example.data.model.PinHasher
import com.example.data.model.PriceRegion
import com.example.data.model.PricingCalculator
import com.example.data.model.RechargeOrderItem
import com.example.data.model.ServiceCategory
import com.example.data.model.SupportTicketItem
import com.example.data.model.TelecomCode
import com.example.data.model.UserProfile
import com.example.data.model.UserSessionItem
import com.example.data.model.WalletSnapshot
import com.example.data.model.YemeniPhoneValidator
import com.example.data.remote.AlHudhoriApiFactory
import com.example.data.remote.OperationType
import com.example.data.remote.handleFirestoreError
import com.google.firebase.Firebase
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.auth
import com.google.firebase.firestore.DocumentSnapshot
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreException
import com.google.firebase.firestore.Query
import com.google.firebase.firestore.snapshots
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.emitAll
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.tasks.await
import java.util.UUID

class AlHudhoriRepository(
    private val db: FirebaseFirestore,
    private val packageDao: CachedPackageDao? = null,
    private val auth: FirebaseAuth = Firebase.auth
) {
    constructor(context: Context, packageDao: CachedPackageDao? = null) : this(
        db = FirebaseFirestore.getInstance(
            context.applicationContext.getString(R.string.firestore_database_id)
        ),
        packageDao = packageDao
    )

    private fun requireUserId(): String {
        return auth.currentUser?.uid?.takeIf { it.isNotBlank() }
            ?: throw IllegalStateException("يجب تسجيل الدخول أولاً قبل الوصول إلى البيانات المالية.")
    }

    private fun <T> unwrapFirestoreFlow(path: String, upstream: Flow<T>): Flow<T> =
        upstream.catch { error ->
            val firestoreError = generateSequence(error) { it.cause }
                .filterIsInstance<FirebaseFirestoreException>()
                .firstOrNull()
            if (firestoreError == null && error is CancellationException) throw error
            val uid = auth.currentUser?.uid
            val toLog = firestoreError ?: (error as? Exception)
            if (toLog != null && !uid.isNullOrBlank()) {
                handleFirestoreError(toLog, OperationType.LIST, path)
            }
            throw error
        }

    fun observeProfile(userId: String): Flow<UserProfile?> = flow {
        val uid = requireUserId()
        check(uid == userId) { "Unauthorized profile observation" }
        val docRef = db.collection("users").document(uid)
        emitAll(
            unwrapFirestoreFlow(
                docRef.path,
                docRef.snapshots().map { snap ->
                    if (snap.exists()) {
                        snap.toObject(UserProfile::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                    } else null
                }
            )
        )
    }

    fun observeWallet(userId: String): Flow<WalletSnapshot> = flow {
        val uid = requireUserId()
        check(uid == userId)
        val docRef = db.collection("users").document(uid).collection("wallets").document("primary")
        emitAll(
            unwrapFirestoreFlow(
                docRef.path,
                docRef.snapshots().map { snap ->
                    snap.toObject(WalletSnapshot::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                        ?: WalletSnapshot(id = "primary", userId = uid)
                }
            )
        )
    }

    fun observeLedgerEntries(userId: String): Flow<List<LedgerEntryItem>> = flow {
        val uid = requireUserId()
        check(uid == userId)
        val path = "users/$uid/ledger_entries"
        emitAll(
            unwrapFirestoreFlow(
                path,
                db.collection("users").document(uid).collection("ledger_entries")
                    .orderBy("createdAt", Query.Direction.DESCENDING)
                    .limit(100)
                    .snapshots()
                    .map { it.toObjects(LedgerEntryItem::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE) }
            )
        )
    }

    fun observeDepositRequests(userId: String): Flow<List<DepositRequestItem>> = flow {
        val uid = requireUserId()
        check(uid == userId)
        val path = "users/$uid/deposit_requests"
        emitAll(
            unwrapFirestoreFlow(
                path,
                db.collection("users").document(uid).collection("deposit_requests")
                    .orderBy("createdAt", Query.Direction.DESCENDING)
                    .limit(100)
                    .snapshots()
                    .map { it.toObjects(DepositRequestItem::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE) }
            )
        )
    }

    fun observeRechargeOrders(userId: String): Flow<List<RechargeOrderItem>> = flow {
        val uid = requireUserId()
        check(uid == userId)
        val path = "users/$uid/recharge_orders"
        emitAll(
            unwrapFirestoreFlow(
                path,
                db.collection("users").document(uid).collection("recharge_orders")
                    .orderBy("createdAt", Query.Direction.DESCENDING)
                    .limit(100)
                    .snapshots()
                    .map { it.toObjects(RechargeOrderItem::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE) }
            )
        )
    }

    fun observeNotifications(userId: String): Flow<List<AppNotificationItem>> = flow {
        val uid = requireUserId()
        check(uid == userId)
        val path = "users/$uid/notifications"
        emitAll(
            unwrapFirestoreFlow(
                path,
                db.collection("users").document(uid).collection("notifications")
                    .orderBy("createdAt", Query.Direction.DESCENDING)
                    .limit(50)
                    .snapshots()
                    .map { it.toObjects(AppNotificationItem::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE) }
            )
        )
    }

    fun observeSessions(userId: String): Flow<List<UserSessionItem>> = flow {
        val uid = requireUserId()
        check(uid == userId)
        val path = "users/$uid/sessions"
        emitAll(
            unwrapFirestoreFlow(
                path,
                db.collection("users").document(uid).collection("sessions")
                    .orderBy("createdAt", Query.Direction.DESCENDING)
                    .limit(20)
                    .snapshots()
                    .map { it.toObjects(UserSessionItem::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE) }
            )
        )
    }

    fun observeCatalogPackages(): Flow<List<CatalogPackageItem>> = flow {
        requireUserId()
        val path = "catalog_packages"
        emitAll(
            unwrapFirestoreFlow(
                path,
                db.collection(path)
                    .whereEqualTo("enabled", true)
                    .snapshots()
                    .map { snapshot ->
                        val remote = snapshot.toObjects(CatalogPackageItem::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                        val resolved = remote.ifEmpty { DefaultCatalogSeed.packages }
                        packageDao?.upsertAll(resolved.map { CachedPackageEntity.fromDomain(it) })
                        resolved
                    }
            )
        )
    }

    suspend fun ensureUserInitialized(userId: String): Result<Unit> {
        val userDoc = db.collection("users").document(userId)
        return try {
            val uid = requireUserId()
            check(uid == userId)
            val currentAuth = auth.currentUser
            val existing = userDoc.get().await()
            if (!existing.exists()) {
                val displayName = currentAuth?.displayName?.takeIf { it.length >= 2 } ?: "عميل الحذوري"
                val email = currentAuth?.email ?: ""
                val profilePayload = mapOf(
                    "userId" to uid,
                    "fullName" to displayName.take(120),
                    "phone" to "",
                    "email" to email.take(160),
                    "priceRegion" to PriceRegion.SANAA.code,
                    "accountStatus" to "ACTIVE",
                    "phoneVerified" to false,
                    "pinConfigured" to false,
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
                userDoc.set(profilePayload).await()
            }

            val walletDoc = userDoc.collection("wallets").document("primary")
            val walletSnap = walletDoc.get().await()
            if (!walletSnap.exists()) {
                val walletPayload = mapOf(
                    "userId" to uid,
                    "currency" to "YER",
                    "availableFils" to 0L,
                    "heldFils" to 0L,
                    "totalDepositedFils" to 0L,
                    "totalSpentFils" to 0L,
                    "totalRefundedFils" to 0L,
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
                walletDoc.set(walletPayload).await()
            }

            val sessionId = "android_${Build.MODEL.replace(Regex("[^a-zA-Z0-9_\\-]"), "_")}".take(64)
            val sessionDoc = userDoc.collection("sessions").document(sessionId)
            val sessionSnap = sessionDoc.get().await()
            if (!sessionSnap.exists()) {
                sessionDoc.set(
                    mapOf(
                        "userId" to uid,
                        "deviceName" to "${Build.MANUFACTURER} ${Build.MODEL}".take(120),
                        "deviceModel" to "Android ${Build.VERSION.RELEASE}".take(120),
                        "active" to true,
                        "createdAt" to FieldValue.serverTimestamp(),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                ).await()
            }
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.WRITE, userDoc.path)
            Result.failure(e)
        }
    }

    suspend fun updateProfileSetup(
        userId: String,
        fullName: String,
        phone: String,
        priceRegion: PriceRegion,
        pin: String?
    ): Result<Unit> {
        val docRef = db.collection("users").document(userId)
        return try {
            val uid = requireUserId()
            check(uid == userId)
            val cleanName = fullName.trim()
            require(cleanName.length in 2..120) { "الاسم الكامل يجب أن يكون بين حرفين و 120 حرفاً" }

            val cleanPhone = phone.trim()
            if (cleanPhone.isNotEmpty()) {
                val phoneRes = YemeniPhoneValidator.validate(cleanPhone)
                require(phoneRes.valid) { phoneRes.errorMessageAr ?: "رقم الهاتف غير صحيح" }
            }

            val updates = mutableMapOf<String, Any>(
                "fullName" to cleanName,
                "phone" to cleanPhone,
                "priceRegion" to priceRegion.code,
                "phoneVerified" to cleanPhone.isNotEmpty(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            if (!pin.isNullOrBlank()) {
                require(Regex("^\\d{4,6}$").matches(pin)) { "رمز العمليات PIN يجب أن يكون 4 إلى 6 أرقام" }
                updates["pinHash"] = PinHasher.hashPin(pin, uid)
                updates["pinConfigured"] = true
            }
            docRef.update(updates).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, docRef.path)
            Result.failure(e)
        }
    }

    suspend fun submitDepositRequest(
        userId: String,
        method: PaymentMethodCode,
        amountYer: Double,
        providerTxnRef: String,
        receiptUri: String?,
        senderNote: String?
    ): Result<String> {
        val depositId = UUID.randomUUID().toString()
        val docRef = db.collection("users").document(userId).collection("deposit_requests").document(depositId)
        return try {
            val uid = requireUserId()
            check(uid == userId)
            val cleanRef = providerTxnRef.trim()
            require(cleanRef.length in 4..128) { "رقم العملية المرجعي يجب أن يكون 4 أحرف على الأقل" }
            val amountFils = Math.round(amountYer * 100.0)
            require(amountFils in 100L..500_000_000L) { "المبلغ يجب أن يكون بين 1 و 5,000,000 ر.ي" }

            val refNo = "DEP-${System.currentTimeMillis().toString(36).uppercase()}"
            val payload = mapOf(
                "userId" to uid,
                "referenceNo" to refNo,
                "methodCode" to method.code,
                "amountFils" to amountFils,
                "providerTxnRef" to cleanRef,
                "receiptUri" to receiptUri?.take(500),
                "senderNote" to senderNote?.trim()?.takeIf { it.isNotEmpty() }?.take(300),
                "status" to DepositStatus.UNDER_REVIEW.code,
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            ).filterValues { it != null }

            docRef.set(payload).await()

            val notifRef = db.collection("users").document(uid).collection("notifications").document(UUID.randomUUID().toString())
            notifRef.set(
                mapOf(
                    "userId" to uid,
                    "titleAr" to "طلب إيداع قيد المراجعة",
                    "bodyAr" to "تم تسجيل طلب الإيداع ($refNo) عبر ${method.nameAr}. سيتم اعتماد الرصيد بعد التحقق المالي الفعلي.",
                    "category" to "DEPOSIT",
                    "read" to false,
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()

            Result.success(refNo)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, docRef.path)
            Result.failure(e)
        }
    }

    suspend fun submitRechargeOrder(
        userId: String,
        operator: TelecomCode,
        rawPhone: String,
        category: ServiceCategory,
        pkg: CatalogPackageItem?,
        customAmountYer: Double?,
        priceRegion: PriceRegion,
        idempotencyKey: String
    ): Result<String> {
        val orderId = UUID.randomUUID().toString()
        val docRef = db.collection("users").document(userId).collection("recharge_orders").document(orderId)
        return try {
            val uid = requireUserId()
            check(uid == userId)
            val phoneCheck = YemeniPhoneValidator.validate(rawPhone, operator)
            require(phoneCheck.valid) { phoneCheck.errorMessageAr ?: "رقم الهاتف غير صحيح" }
            require(idempotencyKey.length >= 8) { "مفتاح منع التكرار غير صالح" }

            val quote = if (pkg != null) {
                PricingCalculator.quotePackage(pkg, priceRegion)
            } else {
                val amt = customAmountYer ?: 0.0
                require(amt >= 100.0 && amt <= 100000.0) { "مبلغ الشحن يجب أن يكون بين 100 و 100,000 ر.ي" }
                PricingCalculator.quoteTopUp(amt, priceRegion)
            }

            val refNo = "ORD-${System.currentTimeMillis().toString(36).uppercase()}"
            val payload = mapOf(
                "userId" to uid,
                "referenceNo" to refNo,
                "idempotencyKey" to idempotencyKey,
                "operatorCode" to operator.code,
                "packageId" to pkg?.id?.take(64),
                "serviceCategory" to category.code,
                "targetPhone" to phoneCheck.normalized,
                "priceRegion" to priceRegion.code,
                "sellPriceFils" to quote.sellPriceFils,
                "commissionFils" to quote.commissionFils,
                "discountFils" to quote.discountFils,
                "totalChargedFils" to quote.totalChargedFils,
                "status" to OrderStatus.NEW.code,
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            ).filterValues { it != null }

            docRef.set(payload).await()

            val notifRef = db.collection("users").document(uid).collection("notifications").document(UUID.randomUUID().toString())
            notifRef.set(
                mapOf(
                    "userId" to uid,
                    "titleAr" to "تم إنشاء طلب شحن جديد",
                    "bodyAr" to "تم تسجيل الطلب ($refNo) لشبكة ${operator.nameAr} للرقم ${phoneCheck.normalized} بحالة: جديدة (بانتظار معالجة الخادم المالي).",
                    "category" to "RECHARGE",
                    "read" to false,
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()

            Result.success(refNo)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, docRef.path)
            Result.failure(e)
        }
    }

    suspend fun markNotificationRead(userId: String, notificationId: String): Result<Unit> {
        val docRef = db.collection("users").document(userId).collection("notifications").document(notificationId)
        return try {
            val uid = requireUserId()
            check(uid == userId)
            docRef.update(mapOf("read" to true, "updatedAt" to FieldValue.serverTimestamp())).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, docRef.path)
            Result.failure(e)
        }
    }

    suspend fun revokeDeviceSession(userId: String, sessionId: String): Result<Unit> {
        val docRef = db.collection("users").document(userId).collection("sessions").document(sessionId)
        return try {
            val uid = requireUserId()
            check(uid == userId)
            docRef.update(mapOf("active" to false, "updatedAt" to FieldValue.serverTimestamp())).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, docRef.path)
            Result.failure(e)
        }
    }

    suspend fun submitSupportTicket(userId: String, subject: String, message: String): Result<Unit> {
        val ticketId = UUID.randomUUID().toString()
        val docRef = db.collection("users").document(userId).collection("support_tickets").document(ticketId)
        return try {
            val uid = requireUserId()
            check(uid == userId)
            require(subject.trim().length in 2..140) { "عنوان التذكرة قصير جداً" }
            require(message.trim().length in 4..1000) { "نص الرسالة قصير جداً" }
            docRef.set(
                mapOf(
                    "userId" to uid,
                    "subjectAr" to subject.trim(),
                    "messageAr" to message.trim(),
                    "status" to "OPEN",
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, docRef.path)
            Result.failure(e)
        }
    }

    suspend fun testBackendConnection(baseUrl: String): Result<String> {
        return try {
            val api = AlHudhoriApiFactory.create(baseUrl)
                ?: return Result.failure(IllegalArgumentException("يرجى إدخال رابط HTTPS صالح للخادم المالي"))
            val health = api.getHealth()
            Result.success("متصل: ${health.service} (توازن الأستاذ: ${if (health.ledgerHealthy) "سليم" else "تنبيه"})")
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            Result.failure(e)
        }
    }
}
