package com.example.ui.viewmodel

import android.util.Log
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.example.data.local.AppPreferencesRepository
import com.example.data.model.AppNotificationItem
import com.example.data.model.CatalogPackageItem
import com.example.data.model.DefaultCatalogSeed
import com.example.data.model.DepositRequestItem
import com.example.data.model.LedgerEntryItem
import com.example.data.model.PaymentMethodCode
import com.example.data.model.PriceRegion
import com.example.data.model.RechargeOrderItem
import com.example.data.model.ServiceCategory
import com.example.data.model.TelecomCode
import com.example.data.model.UserProfile
import com.example.data.model.UserSessionItem
import com.example.data.model.WalletSnapshot
import com.example.data.repository.AlHudhoriRepository
import com.google.firebase.firestore.FirebaseFirestoreException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.util.UUID

sealed interface UiState<out T> {
    data object Loading : UiState<Nothing>
    data class Success<T>(val data: T) : UiState<T>
    data class Error(val message: String) : UiState<Nothing>
}

class AlHudhoriViewModel(
    private val repository: AlHudhoriRepository,
    private val preferences: AppPreferencesRepository,
    val currentUserId: String
) : ViewModel() {

    private val _actionMessage = MutableStateFlow<String?>(null)
    val actionMessage: StateFlow<String?> = _actionMessage.asStateFlow()

    private val _isBusy = MutableStateFlow(false)
    val isBusy: StateFlow<Boolean> = _isBusy.asStateFlow()

    val backendUrl: StateFlow<String> = preferences.backendUrlFlow
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MS), "")

    val profileState: StateFlow<UiState<UserProfile?>> =
        wrapUiState(repository.observeProfile(currentUserId), "profile", null)

    val walletState: StateFlow<UiState<WalletSnapshot>> =
        wrapUiState(repository.observeWallet(currentUserId), "wallet", WalletSnapshot(id = "primary", userId = currentUserId))

    val ledgerState: StateFlow<UiState<List<LedgerEntryItem>>> =
        wrapUiState(repository.observeLedgerEntries(currentUserId), "ledger", emptyList())

    val depositsState: StateFlow<UiState<List<DepositRequestItem>>> =
        wrapUiState(repository.observeDepositRequests(currentUserId), "deposits", emptyList())

    val ordersState: StateFlow<UiState<List<RechargeOrderItem>>> =
        wrapUiState(repository.observeRechargeOrders(currentUserId), "orders", emptyList())

    val notificationsState: StateFlow<UiState<List<AppNotificationItem>>> =
        wrapUiState(repository.observeNotifications(currentUserId), "notifications", emptyList())

    val sessionsState: StateFlow<UiState<List<UserSessionItem>>> =
        wrapUiState(repository.observeSessions(currentUserId), "sessions", emptyList())

    val packagesState: StateFlow<UiState<List<CatalogPackageItem>>> =
        wrapUiState(repository.observeCatalogPackages(), "catalog", DefaultCatalogSeed.packages)

    init {
        viewModelScope.launch {
            val res = repository.ensureUserInitialized(currentUserId)
            res.onFailure { err ->
                _actionMessage.value = "تعذر تهيئة بيانات الحساب: ${err.localizedMessage ?: "خطأ غير معروف"}"
            }
        }
    }

    private fun <T> wrapUiState(
        flow: Flow<T>,
        label: String,
        initialData: T?
    ): StateFlow<UiState<T>> {
        return flow
            .map<T, UiState<T>> { UiState.Success(it) }
            .catch { error ->
                val firestoreError = generateSequence(error) { it.cause }
                    .filterIsInstance<FirebaseFirestoreException>()
                    .firstOrNull()
                if (firestoreError == null && error is CancellationException) throw error
                val rootError = firestoreError ?: error
                Log.w(TAG, "Error observing $label", rootError)
                emit(UiState.Error(rootError.localizedMessage ?: "تعذر تحميل البيانات ($label)"))
            }
            .stateIn(
                scope = viewModelScope,
                started = SharingStarted.WhileSubscribed(STOP_TIMEOUT_MS),
                initialValue = if (initialData != null && label == "catalog") UiState.Success(initialData) else UiState.Loading
            )
    }

    fun clearActionMessage() {
        _actionMessage.value = null
    }

    fun showMessage(msg: String) {
        _actionMessage.value = msg
    }

    fun saveProfileSetup(
        fullName: String,
        phone: String,
        priceRegion: PriceRegion,
        pin: String?,
        onSuccess: () -> Unit = {}
    ) {
        viewModelScope.launch {
            _isBusy.value = true
            val res = repository.updateProfileSetup(currentUserId, fullName, phone, priceRegion, pin)
            _isBusy.value = false
            res.onSuccess {
                _actionMessage.value = "تم حفظ البيانات والإعدادات بنجاح"
                onSuccess()
            }.onFailure { err ->
                _actionMessage.value = err.localizedMessage ?: "فشل حفظ البيانات"
            }
        }
    }

    fun submitDeposit(
        method: PaymentMethodCode,
        amountYer: Double,
        providerTxnRef: String,
        receiptUri: String?,
        senderNote: String?,
        onSuccess: (String) -> Unit
    ) {
        viewModelScope.launch {
            _isBusy.value = true
            val res = repository.submitDepositRequest(
                userId = currentUserId,
                method = method,
                amountYer = amountYer,
                providerTxnRef = providerTxnRef,
                receiptUri = receiptUri,
                senderNote = senderNote
            )
            _isBusy.value = false
            res.onSuccess { refNo ->
                _actionMessage.value = "تم إرسال طلب الإيداع ($refNo) وهو الآن قيد المراجعة"
                onSuccess(refNo)
            }.onFailure { err ->
                _actionMessage.value = err.localizedMessage ?: "تعذر إرسال طلب الإيداع"
            }
        }
    }

    fun submitRechargeOrder(
        operator: TelecomCode,
        targetPhone: String,
        category: ServiceCategory,
        pkg: CatalogPackageItem?,
        customAmountYer: Double?,
        priceRegion: PriceRegion,
        idempotencyKey: String = UUID.randomUUID().toString(),
        onSuccess: (String) -> Unit
    ) {
        viewModelScope.launch {
            _isBusy.value = true
            val res = repository.submitRechargeOrder(
                userId = currentUserId,
                operator = operator,
                rawPhone = targetPhone,
                category = category,
                pkg = pkg,
                customAmountYer = customAmountYer,
                priceRegion = priceRegion,
                idempotencyKey = idempotencyKey
            )
            _isBusy.value = false
            res.onSuccess { refNo ->
                _actionMessage.value = "تم إرسال طلب الشحن ($refNo) بنجاح"
                onSuccess(refNo)
            }.onFailure { err ->
                _actionMessage.value = err.localizedMessage ?: "تعذر إرسال طلب الشحن"
            }
        }
    }

    fun markNotificationRead(notificationId: String) {
        viewModelScope.launch {
            repository.markNotificationRead(currentUserId, notificationId)
        }
    }

    fun revokeSession(sessionId: String) {
        viewModelScope.launch {
            val res = repository.revokeDeviceSession(currentUserId, sessionId)
            res.onSuccess {
                _actionMessage.value = "تم إنهاء جلسة الجهاز"
            }.onFailure { err ->
                _actionMessage.value = err.localizedMessage ?: "تعذر إنهاء الجلسة"
            }
        }
    }

    fun sendSupportTicket(subject: String, message: String, onSuccess: () -> Unit) {
        viewModelScope.launch {
            _isBusy.value = true
            val res = repository.submitSupportTicket(currentUserId, subject, message)
            _isBusy.value = false
            res.onSuccess {
                _actionMessage.value = "تم إرسال تذكرة الدعم الفني بنجاح"
                onSuccess()
            }.onFailure { err ->
                _actionMessage.value = err.localizedMessage ?: "تعذر إرسال الرسالة"
            }
        }
    }

    fun setDarkTheme(enabled: Boolean) {
        viewModelScope.launch { preferences.setDarkMode(enabled) }
    }

    fun saveAndTestBackendUrl(url: String) {
        viewModelScope.launch {
            _isBusy.value = true
            preferences.setBackendUrl(url)
            val res = repository.testBackendConnection(url)
            _isBusy.value = false
            res.onSuccess { msg ->
                _actionMessage.value = msg
            }.onFailure { err ->
                _actionMessage.value = "تعذر الاتصال بالخادم: ${err.localizedMessage ?: "تأكد من تشغيل الخادم"}"
            }
        }
    }

    private companion object {
        const val TAG = "AlHudhoriVM"
        const val STOP_TIMEOUT_MS = 5000L
    }
}
