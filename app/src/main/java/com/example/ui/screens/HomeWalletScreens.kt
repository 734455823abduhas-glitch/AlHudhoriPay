package com.example.ui.screens

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountBalance
import androidx.compose.material.icons.filled.AddCard
import androidx.compose.material.icons.filled.AttachFile
import androidx.compose.material.icons.filled.Bolt
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.LocalOffer
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.PhoneAndroid
import androidx.compose.material.icons.filled.Wifi
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import com.example.data.model.AppNotificationItem
import com.example.data.model.CatalogPackageItem
import com.example.data.model.CurrencyFormatter
import com.example.data.model.DepositRequestItem
import com.example.data.model.LedgerEntryItem
import com.example.data.model.PaymentMethodCode
import com.example.data.model.PriceRegion
import com.example.data.model.RechargeOrderItem
import com.example.data.model.TelecomCode
import com.example.data.model.UserProfile
import com.example.data.model.WalletSnapshot
import com.example.ui.components.AdaptiveContentColumn
import com.example.ui.components.AlHudhoriTopBar
import com.example.ui.components.EmptyStateBanner
import com.example.ui.components.SandboxNoticeCard
import com.example.ui.components.SectionHeader
import com.example.ui.components.StatusPill
import com.example.ui.components.TelecomOperatorCard
import com.example.ui.components.WalletHeroCard
import com.example.ui.theme.SuccessGreen
import com.example.ui.theme.YemeniRed

/**
 * Screen 4: Home Screen (الصفحة الرئيسية)
 */
@Composable
fun HomeScreen(
    profile: UserProfile?,
    wallet: WalletSnapshot,
    orders: List<RechargeOrderItem>,
    packages: List<CatalogPackageItem>,
    notifications: List<AppNotificationItem>,
    onDepositClick: () -> Unit,
    onRechargeBalanceClick: () -> Unit,
    onActivatePackageClick: () -> Unit,
    onSelectOperator: (TelecomCode) -> Unit,
    onOpenNotifications: () -> Unit,
    onOpenHistory: () -> Unit,
    onSelectOfferPackage: (CatalogPackageItem) -> Unit
) {
    val unreadCount = notifications.count { !it.read }
    val region = PriceRegion.fromCode(profile?.priceRegion ?: PriceRegion.SANAA.code)
    val featuredOffers = remember(packages) { packages.filter { it.featured || it.discountFils > 0 } }

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .testTag("home_screen"),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        item {
            AdaptiveContentColumn {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column {
                        Text(
                            text = "مرحباً، ${profile?.fullName?.ifBlank { "عميل الحذوري" } ?: "عميل الحذوري"}",
                            style = MaterialTheme.typography.titleLarge,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = "الحذوري.. شحن ودفع بكل سهولة",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    IconButton(
                        onClick = onOpenNotifications,
                        modifier = Modifier.testTag("home_notifications_button")
                    ) {
                        BadgedBox(
                            badge = {
                                if (unreadCount > 0) {
                                    Badge(containerColor = YemeniRed) {
                                        Text("$unreadCount")
                                    }
                                }
                            }
                        ) {
                            Icon(Icons.Filled.Notifications, contentDescription = "الإشعارات")
                        }
                    }
                }
            }
        }

        item {
            AdaptiveContentColumn {
                WalletHeroCard(wallet = wallet, priceRegionLabel = region.labelAr)
            }
        }

        // Primary 3 quick action buttons: Deposit, Recharge Balance, Activate Package
        item {
            AdaptiveContentColumn {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    QuickActionTile(
                        icon = Icons.Filled.AddCard,
                        label = "إيداع",
                        onClick = onDepositClick,
                        containerColor = MaterialTheme.colorScheme.tertiary,
                        modifier = Modifier.weight(1f).testTag("home_deposit_button")
                    )
                    QuickActionTile(
                        icon = Icons.Filled.PhoneAndroid,
                        label = "شحن رصيد",
                        onClick = onRechargeBalanceClick,
                        containerColor = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.weight(1f).testTag("home_recharge_button")
                    )
                    QuickActionTile(
                        icon = Icons.Filled.Wifi,
                        label = "تفعيل باقة",
                        onClick = onActivatePackageClick,
                        containerColor = MaterialTheme.colorScheme.secondary,
                        modifier = Modifier.weight(1f).testTag("home_packages_button")
                    )
                }
            }
        }

        // 4 Yemeni Telecom Operators
        item {
            AdaptiveContentColumn {
                SectionHeader(title = "شركات الاتصالات اليمنية")
                Spacer(modifier = Modifier.height(6.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    TelecomCode.entries.forEach { op ->
                        TelecomOperatorCard(
                            operator = op,
                            onClick = { onSelectOperator(op) },
                            modifier = Modifier.weight(1f)
                        )
                    }
                }
            }
        }

        // Featured Offers
        if (featuredOffers.isNotEmpty()) {
            item {
                AdaptiveContentColumn {
                    SectionHeader(title = "العروض والباقات المميزة")
                    Spacer(modifier = Modifier.height(6.dp))
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        items(featuredOffers, key = { it.id }) { pkg ->
                            val priceFils = if (region == PriceRegion.ADEN) pkg.priceAdenFils else pkg.priceSanaaFils
                            Card(
                                modifier = Modifier
                                    .width(240.dp)
                                    .clickable { onSelectOfferPackage(pkg) },
                                shape = RoundedCornerShape(16.dp),
                                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                            ) {
                                Column(modifier = Modifier.padding(14.dp)) {
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        Icon(Icons.Filled.LocalOffer, contentDescription = null, tint = YemeniRed, modifier = Modifier.size(18.dp))
                                        Spacer(modifier = Modifier.width(6.dp))
                                        Text(
                                            text = TelecomCode.fromCode(pkg.operatorCode).nameAr,
                                            style = MaterialTheme.typography.labelMedium,
                                            color = MaterialTheme.colorScheme.primary
                                        )
                                    }
                                    Spacer(modifier = Modifier.height(6.dp))
                                    Text(
                                        text = pkg.nameAr,
                                        style = MaterialTheme.typography.titleMedium,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    Text(
                                        text = "${pkg.quotaLabel} • ${pkg.validityLabel}",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                    Spacer(modifier = Modifier.height(8.dp))
                                    Text(
                                        text = CurrencyFormatter.formatYerFromFils(priceFils),
                                        style = MaterialTheme.typography.titleMedium,
                                        color = MaterialTheme.colorScheme.primary,
                                        fontWeight = FontWeight.Bold
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        // Latest Orders
        item {
            AdaptiveContentColumn {
                SectionHeader(
                    title = "أحدث العمليات",
                    actionLabel = "عرض الكل",
                    onAction = onOpenHistory
                )
            }
        }

        if (orders.isEmpty()) {
            item {
                AdaptiveContentColumn {
                    EmptyStateBanner(
                        icon = Icons.Filled.Bolt,
                        title = "لا توجد عمليات شحن بعد",
                        subtitle = "اختر شركة الاتصالات أعلاه لبدء أول عملية شحن أو تفعيل باقة."
                    )
                }
            }
        } else {
            items(orders.take(5), key = { it.id }) { order ->
                AdaptiveContentColumn {
                    OrderSummaryRowCard(order = order)
                }
            }
        }
    }
}

@Composable
private fun QuickActionTile(
    icon: ImageVector,
    label: String,
    onClick: () -> Unit,
    containerColor: androidx.compose.ui.graphics.Color,
    modifier: Modifier = Modifier
) {
    Button(
        onClick = onClick,
        modifier = modifier.height(64.dp),
        shape = RoundedCornerShape(16.dp),
        colors = ButtonDefaults.buttonColors(containerColor = containerColor),
        contentPadding = PaddingValues(horizontal = 8.dp, vertical = 8.dp)
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Icon(icon, contentDescription = label, modifier = Modifier.size(22.dp))
            Spacer(modifier = Modifier.height(4.dp))
            Text(label, style = MaterialTheme.typography.labelMedium, maxLines = 1)
        }
    }
}

@Composable
fun OrderSummaryRowCard(order: RechargeOrderItem, onClick: () -> Unit = {}) {
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick),
        shape = RoundedCornerShape(14.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(14.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = "${TelecomCode.fromCode(order.operatorCode).nameAr} • ${order.targetPhone}",
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.SemiBold
                )
                Text(
                    text = "مرجع: ${order.referenceNo}",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
            Column(horizontalAlignment = Alignment.End) {
                Text(
                    text = CurrencyFormatter.formatYerFromFils(order.totalChargedFils),
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold
                )
                Spacer(modifier = Modifier.height(4.dp))
                StatusPill(statusCode = order.status, isDeposit = false)
            }
        }
    }
}

/**
 * Screen 5: Wallet & Double-Entry Ledger Statement Screen (المحفظة وكشف الحساب)
 */
@Composable
fun WalletScreen(
    wallet: WalletSnapshot,
    ledgerEntries: List<LedgerEntryItem>,
    deposits: List<DepositRequestItem>,
    orders: List<RechargeOrderItem>,
    onDepositClick: () -> Unit,
    onDepositDetails: (String) -> Unit
) {
    var selectedTab by remember { mutableIntStateOf(0) }
    val tabs = listOf("كشف الحساب", "الإيداعات", "الخصومات", "المستردات")

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .testTag("wallet_screen"),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            AdaptiveContentColumn {
                WalletHeroCard(wallet = wallet, priceRegionLabel = "ريال يمني")
                Spacer(modifier = Modifier.height(12.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                    WalletStatMiniCard("إجمالي الإيداعات", CurrencyFormatter.formatYerFromFils(wallet.totalDepositedFils), Modifier.weight(1f))
                    WalletStatMiniCard("إجمالي المشتريات", CurrencyFormatter.formatYerFromFils(wallet.totalSpentFils), Modifier.weight(1f))
                    WalletStatMiniCard("المبالغ المستردة", CurrencyFormatter.formatYerFromFils(wallet.totalRefundedFils), Modifier.weight(1f))
                }
                Spacer(modifier = Modifier.height(10.dp))
                Button(
                    onClick = onDepositClick,
                    modifier = Modifier.fillMaxWidth().height(48.dp).testTag("wallet_add_deposit_button")
                ) {
                    Icon(Icons.Filled.AddCard, contentDescription = null)
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("طلب إيداع جديد في المحفظة")
                }
            }
        }

        item {
            AdaptiveContentColumn {
                TabRow(selectedTabIndex = selectedTab) {
                    tabs.forEachIndexed { index, title ->
                        Tab(
                            selected = selectedTab == index,
                            onClick = { selectedTab = index },
                            text = { Text(title, style = MaterialTheme.typography.labelMedium, maxLines = 1) }
                        )
                    }
                }
            }
        }

        when (selectedTab) {
            0 -> {
                if (ledgerEntries.isEmpty()) {
                    item {
                        AdaptiveContentColumn {
                            EmptyStateBanner(title = "لا توجد قيود محاسبية بعد", subtitle = "جميع الحركات المالية المسجلة من الخادم ستظهر هنا برقم مرجعي فريد.")
                        }
                    }
                } else {
                    items(ledgerEntries, key = { it.id }) { entry ->
                        AdaptiveContentColumn {
                            Card(shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth()) {
                                Row(
                                    modifier = Modifier.fillMaxWidth().padding(14.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(entry.descriptionAr, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
                                        Text("مرجع: ${entry.referenceNo} • ${entry.txType}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    }
                                    Text(
                                        text = "${if (entry.entrySide == "CREDIT") "+" else "-"}${CurrencyFormatter.formatYerFromFils(entry.amountFils)}",
                                        color = if (entry.entrySide == "CREDIT") SuccessGreen else YemeniRed,
                                        style = MaterialTheme.typography.titleMedium,
                                        fontWeight = FontWeight.Bold
                                    )
                                }
                            }
                        }
                    }
                }
            }
            1 -> {
                if (deposits.isEmpty()) {
                    item { AdaptiveContentColumn { EmptyStateBanner(title = "لا توجد إيداعات", subtitle = "يمكنك تقديم طلب إيداع يدوي عبر جوالي أو جيب أو الكريمي.") } }
                } else {
                    items(deposits, key = { it.id }) { dep ->
                        AdaptiveContentColumn {
                            DepositRowCard(dep = dep, onClick = { onDepositDetails(dep.id) })
                        }
                    }
                }
            }
            2 -> {
                val spent = orders.filter { it.status == "SUCCESS" || it.status == "PROCESSING" || it.status == "PENDING" }
                if (spent.isEmpty()) {
                    item { AdaptiveContentColumn { EmptyStateBanner(title = "لا توجد خصومات", subtitle = "عمليات الشحن المعتمدة والمحجوزة ستظهر هنا.") } }
                } else {
                    items(spent, key = { it.id }) { o -> AdaptiveContentColumn { OrderSummaryRowCard(o) } }
                }
            }
            3 -> {
                val refunded = orders.filter { it.status == "REFUNDED" }
                if (refunded.isEmpty()) {
                    item { AdaptiveContentColumn { EmptyStateBanner(title = "لا توجد مبالغ مستردة", subtitle = "أي عملية فاشلة يتم إرجاع قيمتها المحجوزة تلقائياً.") } }
                } else {
                    items(refunded, key = { it.id }) { o -> AdaptiveContentColumn { OrderSummaryRowCard(o) } }
                }
            }
        }
    }
}

@Composable
private fun WalletStatMiniCard(title: String, value: String, modifier: Modifier = Modifier) {
    Card(
        modifier = modifier,
        shape = RoundedCornerShape(14.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
    ) {
        Column(modifier = Modifier.padding(10.dp)) {
            Text(title, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1)
            Spacer(modifier = Modifier.height(4.dp))
            Text(value, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold, maxLines = 1)
        }
    }
}

@Composable
fun DepositRowCard(dep: DepositRequestItem, onClick: () -> Unit) {
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick),
        shape = RoundedCornerShape(14.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(14.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(PaymentMethodCode.fromCode(dep.methodCode).nameAr, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                Text("مرجع: ${dep.referenceNo} • حوالة: ${dep.providerTxnRef}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Column(horizontalAlignment = Alignment.End) {
                Text(CurrencyFormatter.formatYerFromFils(dep.amountFils), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                Spacer(modifier = Modifier.height(4.dp))
                StatusPill(statusCode = dep.status, isDeposit = true)
            }
        }
    }
}

/**
 * Screen 12: Deposits Screen (الإيداعات - جوالي، جيب، ون كاش، موبايل موني، الكريمي)
 */
@Composable
fun DepositsScreen(
    deposits: List<DepositRequestItem>,
    isBusy: Boolean,
    onSubmitDeposit: (PaymentMethodCode, Double, String, String?, String?) -> Unit,
    onOpenDepositDetails: (String) -> Unit,
    onBack: () -> Unit
) {
    var selectedMethod by remember { mutableStateOf(PaymentMethodCode.KURAIMI) }
    var amountText by remember { mutableStateOf("") }
    var txnRef by remember { mutableStateOf("") }
    var note by remember { mutableStateOf("") }
    var receiptUri by remember { mutableStateOf<Uri?>(null) }
    var validationError by remember { mutableStateOf<String?>(null) }

    val clipboard = LocalClipboardManager.current
    val photoPickerLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.PickVisualMedia()
    ) { uri ->
        receiptUri = uri
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .testTag("deposits_screen")
    ) {
        AlHudhoriTopBar(title = "تغذية المحفظة والإيداعات", onBack = onBack)

        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            AdaptiveContentColumn {
                SandboxNoticeCard("لا تُعتمد صورة الإشعار وحدها لإضافة الرصيد؛ يتم إضافة المبلغ إلى محفظتك بعد التحقق المالي الفعلي من وصول الحوالة أو عبر Webhook رسمي.")
                Spacer(modifier = Modifier.height(12.dp))

                SectionHeader(title = "1. اختر وسيلة الإيداع")
                LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    items(PaymentMethodCode.entries) { method ->
                        FilterChip(
                            selected = selectedMethod == method,
                            onClick = { selectedMethod = method },
                            label = { Text(method.nameAr) },
                            modifier = Modifier.testTag("deposit_method_${method.code}")
                        )
                    }
                }

                Spacer(modifier = Modifier.height(12.dp))
                Card(
                    shape = RoundedCornerShape(16.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.55f))
                ) {
                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Filled.AccountBalance, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                            Spacer(modifier = Modifier.width(8.dp))
                            Text("بيانات التحويل — ${selectedMethod.nameAr}", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                        }
                        Text("صاحب الحساب: ${selectedMethod.holderName}", style = MaterialTheme.typography.bodyMedium)
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween, modifier = Modifier.fillMaxWidth()) {
                            Text("رقم الحساب/المحفظة: ${selectedMethod.accountNumber}", style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                            IconButton(onClick = { clipboard.setText(AnnotatedString(selectedMethod.accountNumber)) }) {
                                Icon(Icons.Filled.ContentCopy, contentDescription = "نسخ رقم الحساب")
                            }
                        }
                        Text("التعليمات: ${selectedMethod.instructionsAr}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }

                Spacer(modifier = Modifier.height(12.dp))
                Card(shape = RoundedCornerShape(16.dp)) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Text("2. بيانات الحوالة وإشعار التحويل", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                        OutlinedTextField(
                            value = amountText,
                            onValueChange = { amountText = it.filter { ch -> ch.isDigit() || ch == '.' } },
                            label = { Text("المبلغ بالريال اليمني (ر.ي)") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth().testTag("deposit_amount_input")
                        )
                        OutlinedTextField(
                            value = txnRef,
                            onValueChange = { txnRef = it },
                            label = { Text("رقم العملية / السند المرجعي") },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth().testTag("deposit_ref_input")
                        )
                        OutlinedTextField(
                            value = note,
                            onValueChange = { note = it },
                            label = { Text("ملاحظة (اختياري)") },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth()
                        )

                        OutlinedButton(
                            onClick = {
                                photoPickerLauncher.launch(
                                    PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)
                                )
                            },
                            modifier = Modifier.fillMaxWidth().testTag("deposit_pick_receipt_button")
                        ) {
                            Icon(Icons.Filled.AttachFile, contentDescription = null)
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(if (receiptUri != null) "تم إرفاق صورة الإشعار (تغيير)" else "إرفاق صورة إشعار التحويل")
                        }

                        if (receiptUri != null) {
                            AsyncImage(
                                model = receiptUri,
                                contentDescription = "صورة إشعار التحويل",
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(140.dp)
                                    .clip(RoundedCornerShape(12.dp)),
                                contentScale = ContentScale.Crop
                            )
                        }

                        if (validationError != null) {
                            Text(validationError!!, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
                        }

                        Button(
                            onClick = {
                                val amt = amountText.toDoubleOrNull()
                                if (amt == null || amt <= 0.0) {
                                    validationError = "يرجى إدخال مبلغ صحيح أكبر من صفر"
                                } else if (txnRef.trim().length < 4) {
                                    validationError = "رقم العملية المرجعي مطلوب (4 أحرف على الأقل)"
                                } else {
                                    validationError = null
                                    onSubmitDeposit(selectedMethod, amt, txnRef, receiptUri?.toString(), note)
                                }
                            },
                            enabled = !isBusy,
                            modifier = Modifier.fillMaxWidth().height(50.dp).testTag("deposit_submit_button")
                        ) {
                            Text("إرسال طلب الإيداع للمراجعة")
                        }
                    }
                }

                Spacer(modifier = Modifier.height(14.dp))
                SectionHeader(title = "طلبات الإيداع السابقة")
                Spacer(modifier = Modifier.height(6.dp))
                if (deposits.isEmpty()) {
                    EmptyStateBanner(title = "لا توجد طلبات إيداع", subtitle = "ستظهر جميع طلباتك وحالاتها (قيد المراجعة / معتمد / مرفوض) هنا.")
                } else {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        deposits.forEach { dep ->
                            DepositRowCard(dep = dep, onClick = { onOpenDepositDetails(dep.id) })
                        }
                    }
                }
            }
        }
    }
}

/**
 * Screen 13: Deposit Details Screen (تفاصيل الإيداع)
 */
@Composable
fun DepositDetailsScreen(
    deposit: DepositRequestItem?,
    onBack: () -> Unit
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .testTag("deposit_details_screen")
    ) {
        AlHudhoriTopBar(title = "تفاصيل طلب الإيداع", onBack = onBack)
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(16.dp)
        ) {
            AdaptiveContentColumn {
                if (deposit == null) {
                    EmptyStateBanner(title = "الطلب غير موجود", subtitle = "تعذر العثور على تفاصيل طلب الإيداع المحدد.")
                } else {
                    Card(shape = RoundedCornerShape(18.dp), modifier = Modifier.fillMaxWidth()) {
                        Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text("المرجع: ${deposit.referenceNo}", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                                StatusPill(statusCode = deposit.status, isDeposit = true)
                            }
                            DetailLine("وسيلة الدفع", PaymentMethodCode.fromCode(deposit.methodCode).nameAr)
                            DetailLine("المبلغ", CurrencyFormatter.formatYerFromFils(deposit.amountFils))
                            DetailLine("رقم العملية المرسل", deposit.providerTxnRef)
                            if (!deposit.verifiedBankRef.isNullOrBlank()) {
                                DetailLine("مرجع التحقق البنكي", deposit.verifiedBankRef)
                            }
                            if (!deposit.rejectionReason.isNullOrBlank()) {
                                Surface(color = MaterialTheme.colorScheme.errorContainer, shape = RoundedCornerShape(12.dp), modifier = Modifier.fillMaxWidth()) {
                                    Text(
                                        text = "سبب الرفض: ${deposit.rejectionReason}",
                                        color = MaterialTheme.colorScheme.onErrorContainer,
                                        style = MaterialTheme.typography.bodyMedium,
                                        modifier = Modifier.padding(12.dp)
                                    )
                                }
                            }
                            if (!deposit.receiptUri.isNullOrBlank()) {
                                Text("صورة الإشعار المرفقة:", style = MaterialTheme.typography.labelLarge)
                                AsyncImage(
                                    model = deposit.receiptUri,
                                    contentDescription = "إشعار التحويل",
                                    modifier = Modifier.fillMaxWidth().height(200.dp).clip(RoundedCornerShape(12.dp)),
                                    contentScale = ContentScale.Crop
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun DetailLine(label: String, value: String) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween
    ) {
        Text(label, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(value, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
    }
}
