package com.example.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ReceiptLong
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.PhoneAndroid
import androidx.compose.material.icons.filled.Wifi
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import com.example.data.model.CatalogPackageItem
import com.example.data.model.CurrencyFormatter
import com.example.data.model.OrderStatus
import com.example.data.model.PackagePeriod
import com.example.data.model.PinHasher
import com.example.data.model.PriceRegion
import com.example.data.model.PricingCalculator
import com.example.data.model.RechargeOrderItem
import com.example.data.model.ServiceCategory
import com.example.data.model.TelecomCode
import com.example.data.model.UserProfile
import com.example.data.model.WalletSnapshot
import com.example.data.model.YemeniPhoneValidator
import com.example.ui.components.AdaptiveContentColumn
import com.example.ui.components.AlHudhoriTopBar
import com.example.ui.components.EmptyStateBanner
import com.example.ui.components.SandboxNoticeCard
import com.example.ui.components.SectionHeader
import com.example.ui.components.StatusPill
import com.example.ui.components.TelecomOperatorCard
import java.util.UUID

/**
 * Screen 9: Operator Selection Screen (اختيار شركة الاتصالات)
 */
@Composable
fun OperatorSelectionScreen(
    onSelectOperator: (TelecomCode, ServiceCategory) -> Unit,
    onBack: () -> Unit
) {
    var chosenCategory by remember { mutableStateOf(ServiceCategory.BALANCE) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .testTag("operator_selection_screen")
    ) {
        AlHudhoriTopBar(title = "اختر شركة الاتصالات", onBack = onBack)
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            AdaptiveContentColumn {
                Text("نوع الخدمة:", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                Spacer(modifier = Modifier.height(8.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    ServiceCategory.entries.forEach { cat ->
                        FilterChip(
                            selected = chosenCategory == cat,
                            onClick = { chosenCategory = cat },
                            label = { Text(cat.labelAr) }
                        )
                    }
                }
                Spacer(modifier = Modifier.height(14.dp))
                Text("شركات الاتصالات المتاحة:", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                Spacer(modifier = Modifier.height(10.dp))

                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    TelecomCode.entries.forEach { op ->
                        Card(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable { onSelectOperator(op, chosenCategory) }
                                .testTag("select_operator_${op.code}"),
                            shape = RoundedCornerShape(16.dp)
                        ) {
                            Column(modifier = Modifier.padding(16.dp)) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text("${op.nameAr} (${op.nameEn})", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                                    Surface(color = op.brandColor.copy(alpha = 0.14f), shape = RoundedCornerShape(8.dp)) {
                                        Text(
                                            text = "بادئات: ${op.prefixes.joinToString(" / ")}",
                                            color = op.brandColor,
                                            style = MaterialTheme.typography.labelSmall,
                                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                                        )
                                    }
                                }
                                Spacer(modifier = Modifier.height(6.dp))
                                Text(
                                    text = op.connectorNoteAr,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

/**
 * Screen 6: Balance Recharge Screen (شحن الرصيد)
 */
@Composable
fun BalanceRechargeScreen(
    initialOperator: TelecomCode,
    priceRegion: PriceRegion,
    onProceedToConfirm: (TelecomCode, String, Double) -> Unit,
    onBack: () -> Unit
) {
    var selectedOp by remember(initialOperator) { mutableStateOf(initialOperator) }
    var phone by remember { mutableStateOf("") }
    var amountText by remember { mutableStateOf("500") }
    var errorMsg by remember { mutableStateOf<String?>(null) }
    val quickAmounts = listOf(200, 500, 1000, 2000, 5000)

    val parsedAmount = amountText.toDoubleOrNull() ?: 0.0
    val quote = if (parsedAmount > 0) PricingCalculator.quoteTopUp(parsedAmount, priceRegion) else null

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .testTag("balance_recharge_screen")
    ) {
        AlHudhoriTopBar(title = "شحن رصيد فوري", onBack = onBack)
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            AdaptiveContentColumn {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                    TelecomCode.entries.forEach { op ->
                        TelecomOperatorCard(
                            operator = op,
                            selected = selectedOp == op,
                            onClick = { selectedOp = op },
                            modifier = Modifier.weight(1f)
                        )
                    }
                }
                Spacer(modifier = Modifier.height(14.dp))

                Card(shape = RoundedCornerShape(18.dp)) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        OutlinedTextField(
                            value = phone,
                            onValueChange = { input ->
                                phone = input.filter { it.isDigit() }.take(9)
                                val check = YemeniPhoneValidator.validate(phone)
                                if (check.detectedOperator != null) {
                                    selectedOp = check.detectedOperator
                                }
                            },
                            label = { Text("رقم الهاتف المستهدف") },
                            placeholder = { Text("مثال: 771234567") },
                            leadingIcon = { Icon(Icons.Filled.PhoneAndroid, contentDescription = null) },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth().testTag("recharge_phone_input")
                        )

                        OutlinedTextField(
                            value = amountText,
                            onValueChange = { amountText = it.filter { ch -> ch.isDigit() || ch == '.' } },
                            label = { Text("مبلغ الشحن (ريال يمني)") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth().testTag("recharge_amount_input")
                        )

                        LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            items(quickAmounts) { amt ->
                                FilterChip(
                                    selected = amountText == amt.toString(),
                                    onClick = { amountText = amt.toString() },
                                    label = { Text("$amt ر.ي") }
                                )
                            }
                        }

                        if (quote != null) {
                            Surface(
                                color = MaterialTheme.colorScheme.surfaceVariant,
                                shape = RoundedCornerShape(12.dp),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                    DetailLine("القائمة المعتمدة", priceRegion.labelAr)
                                    DetailLine("مبلغ الرصيد", CurrencyFormatter.formatYerFromFils(quote.sellPriceFils))
                                    DetailLine("عمولة الخدمة", CurrencyFormatter.formatYerFromFils(quote.commissionFils))
                                    HorizontalDivider(modifier = Modifier.padding(vertical = 4.dp))
                                    DetailLine("الإجمالي المطلوب خصمه", CurrencyFormatter.formatYerFromFils(quote.totalChargedFils))
                                }
                            }
                        }

                        if (errorMsg != null) {
                            Text(errorMsg!!, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
                        }

                        Button(
                            onClick = {
                                val check = YemeniPhoneValidator.validate(phone, selectedOp)
                                if (!check.valid) {
                                    errorMsg = check.errorMessageAr
                                } else if (parsedAmount < 100.0 || parsedAmount > 100000.0) {
                                    errorMsg = "مبلغ الشحن يجب أن يكون بين 100 و 100,000 ر.ي"
                                } else {
                                    errorMsg = null
                                    onProceedToConfirm(selectedOp, check.normalized, parsedAmount)
                                }
                            },
                            modifier = Modifier.fillMaxWidth().height(50.dp).testTag("recharge_next_button")
                        ) {
                            Text("متابعة لتأكيد العملية")
                        }
                    }
                }
            }
        }
    }
}

/**
 * Screens 7 & 8: Internet Packages (باقات الإنترنت) & Call Packages (باقات المكالمات)
 */
@Composable
fun PackagesCatalogScreen(
    category: ServiceCategory,
    initialOperator: TelecomCode,
    packages: List<CatalogPackageItem>,
    priceRegion: PriceRegion,
    onSelectPackageForConfirm: (TelecomCode, String, CatalogPackageItem) -> Unit,
    onBack: () -> Unit
) {
    var selectedOp by remember(initialOperator) { mutableStateOf(initialOperator) }
    var selectedPeriod by remember { mutableStateOf<PackagePeriod?>(null) }
    var targetPhone by remember { mutableStateOf("") }
    var errorMsg by remember { mutableStateOf<String?>(null) }

    val filtered = remember(packages, category, selectedOp, selectedPeriod) {
        packages.filter { pkg ->
            pkg.enabled &&
                pkg.category == category.code &&
                pkg.operatorCode == selectedOp.code &&
                (selectedPeriod == null || pkg.period == selectedPeriod!!.code)
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .testTag(if (category == ServiceCategory.INTERNET) "internet_packages_screen" else "call_packages_screen")
    ) {
        AlHudhoriTopBar(title = category.labelAr, onBack = onBack)

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item {
                AdaptiveContentColumn {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                        TelecomCode.entries.forEach { op ->
                            TelecomOperatorCard(
                                operator = op,
                                selected = selectedOp == op,
                                onClick = { selectedOp = op },
                                modifier = Modifier.weight(1f)
                            )
                        }
                    }
                    Spacer(modifier = Modifier.height(10.dp))
                    OutlinedTextField(
                        value = targetPhone,
                        onValueChange = { targetPhone = it.filter { ch -> ch.isDigit() }.take(9) },
                        label = { Text("رقم الهاتف المراد تفعيل الباقة له") },
                        placeholder = { Text("77XXXXXXX") },
                        leadingIcon = { Icon(if (category == ServiceCategory.INTERNET) Icons.Filled.Wifi else Icons.Filled.Call, contentDescription = null) },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth().testTag("package_phone_input")
                    )
                    Spacer(modifier = Modifier.height(8.dp))
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        item {
                            FilterChip(
                                selected = selectedPeriod == null,
                                onClick = { selectedPeriod = null },
                                label = { Text("الكل") }
                            )
                        }
                        items(listOf(PackagePeriod.DAILY, PackagePeriod.WEEKLY, PackagePeriod.MONTHLY, PackagePeriod.FEATURED)) { period ->
                            FilterChip(
                                selected = selectedPeriod == period,
                                onClick = { selectedPeriod = period },
                                label = { Text(period.labelAr) }
                            )
                        }
                    }
                    if (errorMsg != null) {
                        Spacer(modifier = Modifier.height(6.dp))
                        Text(errorMsg!!, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
                    }
                }
            }

            if (filtered.isEmpty()) {
                item {
                    AdaptiveContentColumn {
                        EmptyStateBanner(
                            title = "لا توجد باقات مطابقة",
                            subtitle = "جرّب تغيير نوع الباقة أو شركة الاتصالات."
                        )
                    }
                }
            } else {
                items(filtered, key = { it.id }) { pkg ->
                    val quote = PricingCalculator.quotePackage(pkg, priceRegion)
                    AdaptiveContentColumn {
                        Card(shape = RoundedCornerShape(16.dp), modifier = Modifier.fillMaxWidth()) {
                            Column(modifier = Modifier.padding(16.dp)) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text(pkg.nameAr, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                                    Surface(color = MaterialTheme.colorScheme.primaryContainer, shape = RoundedCornerShape(8.dp)) {
                                        Text(
                                            text = PackagePeriod.fromCode(pkg.period).labelAr,
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.primary,
                                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                                        )
                                    }
                                }
                                Spacer(modifier = Modifier.height(4.dp))
                                Text("${pkg.quotaLabel} • الصلاحية: ${pkg.validityLabel}", style = MaterialTheme.typography.bodyMedium)
                                Text(pkg.descriptionAr, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                Spacer(modifier = Modifier.height(10.dp))
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Column {
                                        Text("السعر (${priceRegion.labelAr})", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                        Text(
                                            text = CurrencyFormatter.formatYerFromFils(quote.totalChargedFils),
                                            style = MaterialTheme.typography.titleMedium,
                                            color = MaterialTheme.colorScheme.primary,
                                            fontWeight = FontWeight.Bold
                                        )
                                    }
                                    Button(
                                        onClick = {
                                            val check = YemeniPhoneValidator.validate(targetPhone, selectedOp)
                                            if (!check.valid) {
                                                errorMsg = check.errorMessageAr
                                            } else {
                                                errorMsg = null
                                                onSelectPackageForConfirm(selectedOp, check.normalized, pkg)
                                            }
                                        },
                                        modifier = Modifier.testTag("activate_pkg_${pkg.id}")
                                    ) {
                                        Text("تفعيل الباقة")
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

/**
 * Screen 10: Recharge Confirmation Screen (تأكيد عملية الشحن)
 */
@Composable
fun ConfirmRechargeScreen(
    operator: TelecomCode,
    targetPhone: String,
    category: ServiceCategory,
    pkg: CatalogPackageItem?,
    customAmountYer: Double?,
    profile: UserProfile?,
    wallet: WalletSnapshot,
    backendUrl: String,
    isBusy: Boolean,
    onConfirmSubmit: (idempotencyKey: String) -> Unit,
    onBack: () -> Unit
) {
    val region = PriceRegion.fromCode(profile?.priceRegion ?: PriceRegion.SANAA.code)
    val quote = remember(pkg, customAmountYer, region) {
        if (pkg != null) PricingCalculator.quotePackage(pkg, region)
        else PricingCalculator.quoteTopUp(customAmountYer ?: 0.0, region)
    }
    val idempotencyKey = remember { UUID.randomUUID().toString() }
    var pinInput by remember { mutableStateOf("") }
    var errorMsg by remember { mutableStateOf<String?>(null) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .testTag("confirm_recharge_screen")
    ) {
        AlHudhoriTopBar(title = "تأكيد عملية الشحن", onBack = onBack)
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            AdaptiveContentColumn {
                if (backendUrl.isBlank()) {
                    SandboxNoticeCard("لم يتم ربط عنوان الخادم المالي الحي بعد. سيتم تسجيل الطلب بحالة (جديدة) في السحابة، ولن يُخصم رصيد أو يُرسل شحن فعلي إلا عبر الخادم وموصل الشركة المصرح به.")
                    Spacer(modifier = Modifier.height(10.dp))
                }

                Card(shape = RoundedCornerShape(18.dp)) {
                    Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("ملخص العملية", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                        DetailLine("شركة الاتصالات", operator.nameAr)
                        DetailLine("الرقم المستهدف", targetPhone)
                        DetailLine("نوع الخدمة", pkg?.nameAr ?: category.labelAr)
                        DetailLine("قائمة التسعير", region.labelAr)
                        DetailLine("سعر الخدمة", CurrencyFormatter.formatYerFromFils(quote.sellPriceFils))
                        DetailLine("العمولة", CurrencyFormatter.formatYerFromFils(quote.commissionFils))
                        if (quote.discountFils > 0) {
                            DetailLine("الخصم", "-${CurrencyFormatter.formatYerFromFils(quote.discountFils)}")
                        }
                        HorizontalDivider()
                        DetailLine("الإجمالي المطلوب", CurrencyFormatter.formatYerFromFils(quote.totalChargedFils))
                        DetailLine("الرصيد المتاح في محفظتك", CurrencyFormatter.formatYerFromFils(wallet.availableFils))
                        Text("مفتاح منع التكرار: ${idempotencyKey.take(12)}...", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }

                Spacer(modifier = Modifier.height(12.dp))

                if (profile?.pinConfigured == true) {
                    OutlinedTextField(
                        value = pinInput,
                        onValueChange = { pinInput = it.filter { ch -> ch.isDigit() }.take(6) },
                        label = { Text("أدخل رمز العمليات PIN للتأكيد") },
                        leadingIcon = { Icon(Icons.Filled.Lock, contentDescription = null) },
                        visualTransformation = PasswordVisualTransformation(),
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth().testTag("confirm_pin_input")
                    )
                    Spacer(modifier = Modifier.height(10.dp))
                }

                if (errorMsg != null) {
                    Text(errorMsg!!, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
                    Spacer(modifier = Modifier.height(8.dp))
                }

                Button(
                    onClick = {
                        if (profile?.pinConfigured == true) {
                            val enteredHash = PinHasher.hashPin(pinInput, profile.userId)
                            if (enteredHash != profile.pinHash) {
                                errorMsg = "رمز العمليات PIN غير صحيح"
                                return@Button
                            }
                        }
                        errorMsg = null
                        onConfirmSubmit(idempotencyKey)
                    },
                    enabled = !isBusy,
                    modifier = Modifier.fillMaxWidth().height(52.dp).testTag("confirm_recharge_submit_button")
                ) {
                    Icon(Icons.Filled.CheckCircle, contentDescription = null)
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("تأكيد وإرسال الطلب")
                }

                Spacer(modifier = Modifier.height(8.dp))
                OutlinedButton(
                    onClick = onBack,
                    modifier = Modifier.fillMaxWidth().height(48.dp)
                ) {
                    Text("تعديل البيانات")
                }
            }
        }
    }
}

/**
 * Screen 11: Transaction History & Status Inquiry Screen (سجل العمليات والاستعلام)
 */
@Composable
fun TransactionHistoryScreen(
    orders: List<RechargeOrderItem>,
    onBack: (() -> Unit)? = null
) {
    var selectedStatus by remember { mutableStateOf<OrderStatus?>(null) }
    var searchPhone by remember { mutableStateOf("") }

    val filtered = remember(orders, selectedStatus, searchPhone) {
        orders.filter { o ->
            (selectedStatus == null || o.status == selectedStatus!!.code) &&
                (searchPhone.isBlank() || o.targetPhone.contains(searchPhone.trim()) || o.referenceNo.contains(searchPhone.trim(), ignoreCase = true))
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .testTag("history_screen")
    ) {
        if (onBack != null) {
            AlHudhoriTopBar(title = "سجل العمليات والاستعلام", onBack = onBack)
        }
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            item {
                AdaptiveContentColumn {
                    if (onBack == null) {
                        SectionHeader(title = "سجل العمليات والاستعلام")
                    }
                    OutlinedTextField(
                        value = searchPhone,
                        onValueChange = { searchPhone = it },
                        label = { Text("ابحث برقم الهاتف أو رقم المرجع") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    Spacer(modifier = Modifier.height(8.dp))
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        item {
                            FilterChip(
                                selected = selectedStatus == null,
                                onClick = { selectedStatus = null },
                                label = { Text("الكل (${orders.size})") }
                            )
                        }
                        items(OrderStatus.entries) { st ->
                            FilterChip(
                                selected = selectedStatus == st,
                                onClick = { selectedStatus = st },
                                label = { Text(st.labelAr) }
                            )
                        }
                    }
                }
            }

            if (filtered.isEmpty()) {
                item {
                    AdaptiveContentColumn {
                        EmptyStateBanner(
                            icon = Icons.AutoMirrored.Filled.ReceiptLong,
                            title = "لا توجد عمليات مطابقة",
                            subtitle = "جميع طلبات الشحن والباقات وحالاتها ستظهر هنا فوراً."
                        )
                    }
                }
            } else {
                items(filtered, key = { it.id }) { order ->
                    AdaptiveContentColumn {
                        OrderSummaryRowCard(order = order)
                    }
                }
            }
        }
    }
}
