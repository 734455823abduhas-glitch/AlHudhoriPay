package com.example.ui.navigation

import androidx.activity.compose.BackHandler
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ReceiptLong
import androidx.compose.material.icons.automirrored.outlined.ReceiptLong
import androidx.compose.material.icons.filled.AccountBalanceWallet
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.PhoneAndroid
import androidx.compose.material.icons.outlined.AccountBalanceWallet
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.Person
import androidx.compose.material.icons.outlined.PhoneAndroid
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationRail
import androidx.compose.material3.NavigationRailItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import androidx.credentials.CredentialManager
import androidx.lifecycle.ViewModelProvider.AndroidViewModelFactory.Companion.APPLICATION_KEY
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import com.example.R
import com.example.data.local.AlHudhoriDatabase
import com.example.data.local.AppPreferencesRepository
import com.example.data.model.CatalogPackageItem
import com.example.data.model.DefaultCatalogSeed
import com.example.data.model.PriceRegion
import com.example.data.model.ServiceCategory
import com.example.data.model.TelecomCode
import com.example.data.model.WalletSnapshot
import com.example.data.repository.AlHudhoriRepository
import com.example.ui.auth.signOut
import com.example.ui.screens.AuthLoginScreen
import com.example.ui.screens.BalanceRechargeScreen
import com.example.ui.screens.ConfirmRechargeScreen
import com.example.ui.screens.DepositDetailsScreen
import com.example.ui.screens.DepositsScreen
import com.example.ui.screens.FaqScreen
import com.example.ui.screens.HomeScreen
import com.example.ui.screens.NotificationsScreen
import com.example.ui.screens.OperatorSelectionScreen
import com.example.ui.screens.PackagesCatalogScreen
import com.example.ui.screens.PrivacyScreen
import com.example.ui.screens.ProfileScreen
import com.example.ui.screens.RegisterSetupScreen
import com.example.ui.screens.SplashScreen
import com.example.ui.screens.SupportScreen
import com.example.ui.screens.TermsScreen
import com.example.ui.screens.TransactionHistoryScreen
import com.example.ui.screens.WalletScreen
import com.example.ui.theme.AlHudhoriTheme
import com.example.ui.viewmodel.AlHudhoriViewModel
import com.example.ui.viewmodel.UiState
import com.google.firebase.Firebase
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.auth
import com.google.firebase.firestore.FirebaseFirestore

object Routes {
    const val HOME = "home"
    const val WALLET = "wallet"
    const val OPERATORS = "operators"
    const val HISTORY = "history"
    const val PROFILE = "profile"
    const val REGISTER_SETUP = "register_setup"
    const val RECHARGE_BALANCE = "recharge_balance"
    const val INTERNET_PACKAGES = "internet_packages"
    const val CALL_PACKAGES = "call_packages"
    const val CONFIRM_RECHARGE = "confirm_recharge"
    const val DEPOSITS = "deposits"
    const val DEPOSIT_DETAILS = "deposit_details"
    const val NOTIFICATIONS = "notifications"
    const val SUPPORT = "support"
    const val FAQ = "faq"
    const val TERMS = "terms"
    const val PRIVACY = "privacy"
}

private data class TopDestination(
    val route: String,
    val label: String,
    val selectedIcon: ImageVector,
    val unselectedIcon: ImageVector,
    val tag: String
)

private val topDestinations = listOf(
    TopDestination(Routes.HOME, "الرئيسية", Icons.Filled.Home, Icons.Outlined.Home, "nav_home"),
    TopDestination(Routes.WALLET, "المحفظة", Icons.Filled.AccountBalanceWallet, Icons.Outlined.AccountBalanceWallet, "nav_wallet"),
    TopDestination(Routes.OPERATORS, "الشحن", Icons.Filled.PhoneAndroid, Icons.Outlined.PhoneAndroid, "nav_operators"),
    TopDestination(Routes.HISTORY, "العمليات", Icons.AutoMirrored.Filled.ReceiptLong, Icons.AutoMirrored.Outlined.ReceiptLong, "nav_history"),
    TopDestination(Routes.PROFILE, "حسابي", Icons.Filled.Person, Icons.Outlined.Person, "nav_profile")
)

private data class PendingOrderDraft(
    val operator: TelecomCode = TelecomCode.YM,
    val targetPhone: String = "",
    val category: ServiceCategory = ServiceCategory.BALANCE,
    val pkg: CatalogPackageItem? = null,
    val customAmountYer: Double? = null
)

@Composable
fun AlHudhoriRootApp() {
    val context = LocalContext.current
    val preferences = remember(context) { AppPreferencesRepository(context.applicationContext) }
    val darkOverride by preferences.darkModeFlow.collectAsState(initial = null)
    val isDarkTheme = darkOverride ?: androidx.compose.foundation.isSystemInDarkTheme()

    var showSplash by remember { mutableStateOf(true) }
    var currentUser by remember { mutableStateOf(Firebase.auth.currentUser) }
    var preAuthLegal by remember { mutableStateOf<String?>(null) }

    DisposableEffect(Unit) {
        val listener = FirebaseAuth.AuthStateListener { auth ->
            currentUser = auth.currentUser
        }
        Firebase.auth.addAuthStateListener(listener)
        onDispose { Firebase.auth.removeAuthStateListener(listener) }
    }

    AlHudhoriTheme(darkTheme = isDarkTheme) {
        when {
            showSplash -> {
                SplashScreen(onFinished = { showSplash = false })
            }
            currentUser == null -> {
                when (preAuthLegal) {
                    "terms" -> {
                        BackHandler { preAuthLegal = null }
                        TermsScreen(onBack = { preAuthLegal = null })
                    }
                    "privacy" -> {
                        BackHandler { preAuthLegal = null }
                        PrivacyScreen(onBack = { preAuthLegal = null })
                    }
                    else -> {
                        AuthLoginScreen(
                            onAuthSuccess = { currentUser = Firebase.auth.currentUser },
                            onOpenTerms = { preAuthLegal = "terms" },
                            onOpenPrivacy = { preAuthLegal = "privacy" }
                        )
                    }
                }
            }
            else -> {
                val uid = currentUser!!.uid
                key(uid) {
                    AuthenticatedMainApp(
                        currentUserId = uid,
                        preferences = preferences,
                        isDarkTheme = isDarkTheme
                    )
                }
            }
        }
    }
}

@Composable
private fun AuthenticatedMainApp(
    currentUserId: String,
    preferences: AppPreferencesRepository,
    isDarkTheme: Boolean
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val credentialManager = remember(context) { CredentialManager.create(context) }

    val viewModel: AlHudhoriViewModel = viewModel(
        key = currentUserId,
        factory = viewModelFactory {
            initializer {
                val app = checkNotNull(this[APPLICATION_KEY])
                val dbId = app.getString(R.string.firestore_database_id)
                val firestore = FirebaseFirestore.getInstance(dbId)
                val roomDao = AlHudhoriDatabase.getInstance(app).cachedPackageDao()
                val repo = AlHudhoriRepository(db = firestore, packageDao = roomDao)
                AlHudhoriViewModel(repository = repo, preferences = preferences, currentUserId = currentUserId)
            }
        }
    )

    val profileState by viewModel.profileState.collectAsStateWithLifecycle()
    val walletState by viewModel.walletState.collectAsStateWithLifecycle()
    val ledgerState by viewModel.ledgerState.collectAsStateWithLifecycle()
    val depositsState by viewModel.depositsState.collectAsStateWithLifecycle()
    val ordersState by viewModel.ordersState.collectAsStateWithLifecycle()
    val notificationsState by viewModel.notificationsState.collectAsStateWithLifecycle()
    val sessionsState by viewModel.sessionsState.collectAsStateWithLifecycle()
    val packagesState by viewModel.packagesState.collectAsStateWithLifecycle()
    val actionMessage by viewModel.actionMessage.collectAsStateWithLifecycle()
    val isBusy by viewModel.isBusy.collectAsStateWithLifecycle()
    val backendUrl by viewModel.backendUrl.collectAsStateWithLifecycle()

    val profile = (profileState as? UiState.Success)?.data
    val wallet = (walletState as? UiState.Success)?.data ?: WalletSnapshot(id = "primary", userId = currentUserId)
    val ledger = (ledgerState as? UiState.Success)?.data ?: emptyList()
    val deposits = (depositsState as? UiState.Success)?.data ?: emptyList()
    val orders = (ordersState as? UiState.Success)?.data ?: emptyList()
    val notifications = (notificationsState as? UiState.Success)?.data ?: emptyList()
    val sessions = (sessionsState as? UiState.Success)?.data ?: emptyList()
    val packages = (packagesState as? UiState.Success)?.data ?: DefaultCatalogSeed.packages

    val navController = rememberNavController()
    val navBackStack by navController.currentBackStackEntryAsState()
    val currentRoute = navBackStack?.destination?.route
    val showBottomOrRail = topDestinations.any { it.route == currentRoute }
    val snackbarHostState = remember { SnackbarHostState() }

    var selectedOperator by remember { mutableStateOf(TelecomCode.YM) }
    var pendingDraft by remember { mutableStateOf(PendingOrderDraft()) }
    var selectedDepositId by remember { mutableStateOf("") }

    LaunchedEffect(actionMessage) {
        val msg = actionMessage
        if (!msg.isNullOrBlank()) {
            snackbarHostState.showSnackbar(msg)
            viewModel.clearActionMessage()
        }
    }

    fun navigateTop(route: String) {
        navController.navigate(route) {
            popUpTo(navController.graph.findStartDestination().id) { saveState = true }
            launchSingleTop = true
            restoreState = true
        }
    }

    BoxWithConstraints(modifier = Modifier.fillMaxSize()) {
        val useRail = maxWidth >= 720.dp

        Scaffold(
            modifier = Modifier.fillMaxSize(),
            contentWindowInsets = WindowInsets.safeDrawing,
            snackbarHost = { SnackbarHost(hostState = snackbarHostState) },
            bottomBar = {
                if (showBottomOrRail && !useRail) {
                    NavigationBar(windowInsets = WindowInsets.navigationBars) {
                        topDestinations.forEach { dest ->
                            val selected = currentRoute == dest.route
                            NavigationBarItem(
                                selected = selected,
                                onClick = { navigateTop(dest.route) },
                                icon = {
                                    Icon(
                                        imageVector = if (selected) dest.selectedIcon else dest.unselectedIcon,
                                        contentDescription = dest.label
                                    )
                                },
                                label = { Text(dest.label) },
                                modifier = Modifier.testTag(dest.tag)
                            )
                        }
                    }
                }
            }
        ) { innerPadding ->
            Row(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding)
            ) {
                if (showBottomOrRail && useRail) {
                    NavigationRail {
                        topDestinations.forEach { dest ->
                            val selected = currentRoute == dest.route
                            NavigationRailItem(
                                selected = selected,
                                onClick = { navigateTop(dest.route) },
                                icon = {
                                    Icon(
                                        imageVector = if (selected) dest.selectedIcon else dest.unselectedIcon,
                                        contentDescription = dest.label
                                    )
                                },
                                label = { Text(dest.label) },
                                modifier = Modifier.testTag(dest.tag)
                            )
                        }
                    }
                }

                Box(modifier = Modifier.weight(1f).fillMaxSize()) {
                    NavHost(
                        navController = navController,
                        startDestination = Routes.HOME,
                        enterTransition = { fadeIn() },
                        exitTransition = { fadeOut() }
                    ) {
                        composable(Routes.HOME) {
                            HomeScreen(
                                profile = profile,
                                wallet = wallet,
                                orders = orders,
                                packages = packages,
                                notifications = notifications,
                                onDepositClick = { navController.navigate(Routes.DEPOSITS) },
                                onRechargeBalanceClick = { navController.navigate(Routes.RECHARGE_BALANCE) },
                                onActivatePackageClick = { navController.navigate(Routes.INTERNET_PACKAGES) },
                                onSelectOperator = { op ->
                                    selectedOperator = op
                                    navController.navigate(Routes.RECHARGE_BALANCE)
                                },
                                onOpenNotifications = { navController.navigate(Routes.NOTIFICATIONS) },
                                onOpenHistory = { navigateTop(Routes.HISTORY) },
                                onSelectOfferPackage = { pkg ->
                                    selectedOperator = TelecomCode.fromCode(pkg.operatorCode)
                                    val route = if (pkg.category == ServiceCategory.CALLS.code) Routes.CALL_PACKAGES else Routes.INTERNET_PACKAGES
                                    navController.navigate(route)
                                }
                            )
                        }

                        composable(Routes.WALLET) {
                            WalletScreen(
                                wallet = wallet,
                                ledgerEntries = ledger,
                                deposits = deposits,
                                orders = orders,
                                onDepositClick = { navController.navigate(Routes.DEPOSITS) },
                                onDepositDetails = { id ->
                                    selectedDepositId = id
                                    navController.navigate(Routes.DEPOSIT_DETAILS)
                                }
                            )
                        }

                        composable(Routes.OPERATORS) {
                            OperatorSelectionScreen(
                                onSelectOperator = { op, cat ->
                                    selectedOperator = op
                                    when (cat) {
                                        ServiceCategory.BALANCE -> navController.navigate(Routes.RECHARGE_BALANCE)
                                        ServiceCategory.INTERNET -> navController.navigate(Routes.INTERNET_PACKAGES)
                                        ServiceCategory.CALLS -> navController.navigate(Routes.CALL_PACKAGES)
                                    }
                                },
                                onBack = { navigateTop(Routes.HOME) }
                            )
                        }

                        composable(Routes.HISTORY) {
                            TransactionHistoryScreen(orders = orders)
                        }

                        composable(Routes.PROFILE) {
                            ProfileScreen(
                                profile = profile,
                                sessions = sessions,
                                isDarkTheme = isDarkTheme,
                                backendUrl = backendUrl,
                                isBusy = isBusy,
                                onEditProfile = { navController.navigate(Routes.REGISTER_SETUP) },
                                onToggleDarkTheme = { viewModel.setDarkTheme(it) },
                                onRevokeSession = { viewModel.revokeSession(it) },
                                onSaveBackendUrl = { viewModel.saveAndTestBackendUrl(it) },
                                onOpenSupport = { navController.navigate(Routes.SUPPORT) },
                                onOpenFaq = { navController.navigate(Routes.FAQ) },
                                onOpenTerms = { navController.navigate(Routes.TERMS) },
                                onOpenPrivacy = { navController.navigate(Routes.PRIVACY) },
                                onSignOut = {
                                    signOut(credentialManager = credentialManager, scope = scope)
                                }
                            )
                        }

                        composable(Routes.REGISTER_SETUP) {
                            RegisterSetupScreen(
                                initialFullName = profile?.fullName ?: "",
                                initialPhone = profile?.phone ?: "",
                                initialRegion = PriceRegion.fromCode(profile?.priceRegion ?: PriceRegion.SANAA.code),
                                isBusy = isBusy,
                                onSave = { name, phone, region, pin ->
                                    viewModel.saveProfileSetup(name, phone, region, pin) {
                                        navController.popBackStack()
                                    }
                                },
                                onBack = { navController.popBackStack() }
                            )
                        }

                        composable(Routes.RECHARGE_BALANCE) {
                            BalanceRechargeScreen(
                                initialOperator = selectedOperator,
                                priceRegion = PriceRegion.fromCode(profile?.priceRegion ?: PriceRegion.SANAA.code),
                                onProceedToConfirm = { op, phone, amount ->
                                    pendingDraft = PendingOrderDraft(
                                        operator = op,
                                        targetPhone = phone,
                                        category = ServiceCategory.BALANCE,
                                        pkg = null,
                                        customAmountYer = amount
                                    )
                                    navController.navigate(Routes.CONFIRM_RECHARGE)
                                },
                                onBack = { navController.popBackStack() }
                            )
                        }

                        composable(Routes.INTERNET_PACKAGES) {
                            PackagesCatalogScreen(
                                category = ServiceCategory.INTERNET,
                                initialOperator = selectedOperator,
                                packages = packages,
                                priceRegion = PriceRegion.fromCode(profile?.priceRegion ?: PriceRegion.SANAA.code),
                                onSelectPackageForConfirm = { op, phone, pkg ->
                                    pendingDraft = PendingOrderDraft(
                                        operator = op,
                                        targetPhone = phone,
                                        category = ServiceCategory.INTERNET,
                                        pkg = pkg,
                                        customAmountYer = null
                                    )
                                    navController.navigate(Routes.CONFIRM_RECHARGE)
                                },
                                onBack = { navController.popBackStack() }
                            )
                        }

                        composable(Routes.CALL_PACKAGES) {
                            PackagesCatalogScreen(
                                category = ServiceCategory.CALLS,
                                initialOperator = selectedOperator,
                                packages = packages,
                                priceRegion = PriceRegion.fromCode(profile?.priceRegion ?: PriceRegion.SANAA.code),
                                onSelectPackageForConfirm = { op, phone, pkg ->
                                    pendingDraft = PendingOrderDraft(
                                        operator = op,
                                        targetPhone = phone,
                                        category = ServiceCategory.CALLS,
                                        pkg = pkg,
                                        customAmountYer = null
                                    )
                                    navController.navigate(Routes.CONFIRM_RECHARGE)
                                },
                                onBack = { navController.popBackStack() }
                            )
                        }

                        composable(Routes.CONFIRM_RECHARGE) {
                            ConfirmRechargeScreen(
                                operator = pendingDraft.operator,
                                targetPhone = pendingDraft.targetPhone,
                                category = pendingDraft.category,
                                pkg = pendingDraft.pkg,
                                customAmountYer = pendingDraft.customAmountYer,
                                profile = profile,
                                wallet = wallet,
                                backendUrl = backendUrl,
                                isBusy = isBusy,
                                onConfirmSubmit = { idemKey ->
                                    viewModel.submitRechargeOrder(
                                        operator = pendingDraft.operator,
                                        targetPhone = pendingDraft.targetPhone,
                                        category = pendingDraft.category,
                                        pkg = pendingDraft.pkg,
                                        customAmountYer = pendingDraft.customAmountYer,
                                        priceRegion = PriceRegion.fromCode(profile?.priceRegion ?: PriceRegion.SANAA.code),
                                        idempotencyKey = idemKey
                                    ) {
                                        navController.navigate(Routes.HISTORY) {
                                            popUpTo(Routes.HOME) { saveState = true }
                                        }
                                    }
                                },
                                onBack = { navController.popBackStack() }
                            )
                        }

                        composable(Routes.DEPOSITS) {
                            DepositsScreen(
                                deposits = deposits,
                                isBusy = isBusy,
                                onSubmitDeposit = { method, amt, ref, uri, note ->
                                    viewModel.submitDeposit(method, amt, ref, uri, note) {
                                        // Stay or navigate to wallet
                                    }
                                },
                                onOpenDepositDetails = { id ->
                                    selectedDepositId = id
                                    navController.navigate(Routes.DEPOSIT_DETAILS)
                                },
                                onBack = { navController.popBackStack() }
                            )
                        }

                        composable(Routes.DEPOSIT_DETAILS) {
                            val dep = deposits.firstOrNull { it.id == selectedDepositId }
                            DepositDetailsScreen(
                                deposit = dep,
                                onBack = { navController.popBackStack() }
                            )
                        }

                        composable(Routes.NOTIFICATIONS) {
                            NotificationsScreen(
                                notifications = notifications,
                                onMarkRead = { viewModel.markNotificationRead(it) },
                                onBack = { navController.popBackStack() }
                            )
                        }

                        composable(Routes.SUPPORT) {
                            SupportScreen(
                                isBusy = isBusy,
                                onSubmitTicket = { subj, msg ->
                                    viewModel.sendSupportTicket(subj, msg) {
                                        navController.popBackStack()
                                    }
                                },
                                onBack = { navController.popBackStack() }
                            )
                        }

                        composable(Routes.FAQ) { FaqScreen(onBack = { navController.popBackStack() }) }
                        composable(Routes.TERMS) { TermsScreen(onBack = { navController.popBackStack() }) }
                        composable(Routes.PRIVACY) { PrivacyScreen(onBack = { navController.popBackStack() }) }
                    }
                }
            }
        }
    }
}
