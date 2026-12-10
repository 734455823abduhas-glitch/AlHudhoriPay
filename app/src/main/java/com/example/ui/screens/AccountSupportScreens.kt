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
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ExitToApp
import androidx.compose.material.icons.automirrored.filled.Help
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.DarkMode
import androidx.compose.material.icons.filled.Description
import androidx.compose.material.icons.filled.Devices
import androidx.compose.material.icons.filled.Dns
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.PrivacyTip
import androidx.compose.material.icons.filled.SupportAgent
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.data.model.AppNotificationItem
import com.example.data.model.PriceRegion
import com.example.data.model.TelecomCode
import com.example.data.model.UserProfile
import com.example.data.model.UserSessionItem
import com.example.ui.components.AdaptiveContentColumn
import com.example.ui.components.AlHudhoriTopBar
import com.example.ui.components.EmptyStateBanner
import com.example.ui.components.SandboxNoticeCard
import com.example.ui.components.SectionHeader

/**
 * Screen 14: Notifications Screen (الإشعارات)
 */
@Composable
fun NotificationsScreen(
    notifications: List<AppNotificationItem>,
    onMarkRead: (String) -> Unit,
    onBack: () -> Unit
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .testTag("notifications_screen")
    ) {
        AlHudhoriTopBar(title = "الإشعارات والتنبيهات", onBack = onBack)
        if (notifications.isEmpty()) {
            Column(modifier = Modifier.padding(16.dp)) {
                AdaptiveContentColumn {
                    EmptyStateBanner(
                        icon = Icons.Filled.Notifications,
                        title = "لا توجد إشعارات حالياً",
                        subtitle = "ستصلك إشعارات فورية عند مراجعة الإيداعات وتنفيذ عمليات الشحن."
                    )
                }
            }
        } else {
            LazyColumn(
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                items(notifications, key = { it.id }) { item ->
                    AdaptiveContentColumn {
                        Card(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable { if (!item.read) onMarkRead(item.id) },
                            colors = CardDefaults.cardColors(
                                containerColor = if (item.read) MaterialTheme.colorScheme.surface else MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.45f)
                            ),
                            shape = RoundedCornerShape(14.dp)
                        ) {
                            Column(modifier = Modifier.padding(14.dp)) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text(item.titleAr, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                                    if (!item.read) {
                                        Surface(color = MaterialTheme.colorScheme.tertiary, shape = RoundedCornerShape(8.dp)) {
                                            Text("جديد", color = MaterialTheme.colorScheme.onTertiary, style = MaterialTheme.typography.labelSmall, modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp))
                                        }
                                    }
                                }
                                Spacer(modifier = Modifier.height(4.dp))
                                Text(item.bodyAr, style = MaterialTheme.typography.bodyMedium)
                            }
                        }
                    }
                }
            }
        }
    }
}

/**
 * Screen 15: Profile, Sessions & Connector/Server Setup Screen (الملف الشخصي وإدارة الجلسات والربط)
 */
@Composable
fun ProfileScreen(
    profile: UserProfile?,
    sessions: List<UserSessionItem>,
    isDarkTheme: Boolean,
    backendUrl: String,
    isBusy: Boolean,
    onEditProfile: () -> Unit,
    onToggleDarkTheme: (Boolean) -> Unit,
    onRevokeSession: (String) -> Unit,
    onSaveBackendUrl: (String) -> Unit,
    onOpenSupport: () -> Unit,
    onOpenFaq: () -> Unit,
    onOpenTerms: () -> Unit,
    onOpenPrivacy: () -> Unit,
    onSignOut: () -> Unit
) {
    var serverInput by remember(backendUrl) { mutableStateOf(backendUrl) }
    var showConnectorsSetup by remember { mutableStateOf(false) }

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .testTag("profile_screen"),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            AdaptiveContentColumn {
                Card(shape = RoundedCornerShape(18.dp), modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(profile?.fullName?.ifBlank { "عميل الحذوري" } ?: "عميل الحذوري", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                                Text(profile?.email ?: "", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                Text(
                                    text = "الهاتف: ${profile?.phone?.ifBlank { "غير مسجل" } ?: "غير مسجل"} • ${PriceRegion.fromCode(profile?.priceRegion ?: "SANAA").labelAr}",
                                    style = MaterialTheme.typography.bodyMedium
                                )
                            }
                            OutlinedButton(
                                onClick = onEditProfile,
                                modifier = Modifier.testTag("profile_edit_button")
                            ) {
                                Icon(Icons.Filled.Edit, contentDescription = "تعديل البيانات")
                                Spacer(modifier = Modifier.width(6.dp))
                                Text("تعديل / PIN")
                            }
                        }
                    }
                }
            }
        }

        item {
            AdaptiveContentColumn {
                Card(shape = RoundedCornerShape(16.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Filled.DarkMode, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                            Spacer(modifier = Modifier.width(10.dp))
                            Text("الوضع الليلي الداكن", style = MaterialTheme.typography.titleMedium)
                        }
                        Switch(
                            checked = isDarkTheme,
                            onCheckedChange = onToggleDarkTheme,
                            modifier = Modifier.testTag("dark_mode_switch")
                        )
                    }
                }
            }
        }

        // Backend Server & Official Telecom Connector Setup Card
        item {
            AdaptiveContentColumn {
                Card(shape = RoundedCornerShape(16.dp)) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Filled.Dns, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                            Spacer(modifier = Modifier.width(8.dp))
                            Text("إعدادات الخادم المالي وموصلات الشركات", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                        }
                        OutlinedTextField(
                            value = serverInput,
                            onValueChange = { serverInput = it },
                            label = { Text("رابط الخادم المالي (HTTPS)") },
                            placeholder = { Text("https://api.alhudhori.example") },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth()
                        )
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(
                                onClick = { onSaveBackendUrl(serverInput) },
                                enabled = !isBusy,
                                modifier = Modifier.weight(1f)
                            ) {
                                Text("حفظ واختبار الاتصال")
                            }
                            TextButton(onClick = { showConnectorsSetup = !showConnectorsSetup }) {
                                Text(if (showConnectorsSetup) "إخفاء المتطلبات" else "متطلبات الربط الرسمي")
                            }
                        }
                        if (showConnectorsSetup) {
                            SandboxNoticeCard(
                                "يتطلب تفعيل الشحن المباشر توفير:\n" +
                                    "1. اعتماد الحساب التجاري ومفاتيح API لشركات (يمن موبايل، YOU، سبأفون، Y) داخل متغيرات البيئة على الخادم.\n" +
                                    "2. إعداد أسرار Webhook في الخادم لبوابات الدفع (جوالي، جيب، ون كاش، الكريمي).\n" +
                                    "3. نشر الخادم عبر HTTPS وربط عنوانه أعلاه."
                            )
                            TelecomCode.entries.forEach { op ->
                                Text("• ${op.nameAr}: ${op.connectorNoteAr}", style = MaterialTheme.typography.bodySmall)
                            }
                        }
                    }
                }
            }
        }

        // Active Devices & Sessions
        item {
            AdaptiveContentColumn {
                SectionHeader(title = "إدارة الأجهزة والجلسات النشطة")
            }
        }
        items(sessions, key = { it.id }) { session ->
            AdaptiveContentColumn {
                Card(shape = RoundedCornerShape(14.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(14.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.weight(1f)) {
                            Icon(Icons.Filled.Devices, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                            Spacer(modifier = Modifier.width(10.dp))
                            Column {
                                Text(session.deviceName, style = MaterialTheme.typography.titleMedium)
                                Text(
                                    text = "${session.deviceModel} • ${if (session.active) "نشط" else "منتهي"}",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }
                        if (session.active) {
                            TextButton(onClick = { onRevokeSession(session.id) }) {
                                Text("إنهاء", color = MaterialTheme.colorScheme.error)
                            }
                        }
                    }
                }
            }
        }

        // Support & Legal Links
        item {
            AdaptiveContentColumn {
                Card(shape = RoundedCornerShape(16.dp)) {
                    Column {
                        ProfileNavRow(Icons.Filled.SupportAgent, "الدعم الفني ورفع تذكرة", onOpenSupport, "nav_support")
                        HorizontalDivider()
                        ProfileNavRow(Icons.AutoMirrored.Filled.Help, "المساعدة والأسئلة الشائعة", onOpenFaq, "nav_faq")
                        HorizontalDivider()
                        ProfileNavRow(Icons.Filled.Description, "الشروط والأحكام", onOpenTerms, "nav_terms")
                        HorizontalDivider()
                        ProfileNavRow(Icons.Filled.PrivacyTip, "سياسة الخصوصية وحماية البيانات", onOpenPrivacy, "nav_privacy")
                    }
                }
            }
        }

        item {
            AdaptiveContentColumn {
                Button(
                    onClick = onSignOut,
                    colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error),
                    modifier = Modifier.fillMaxWidth().height(50.dp).testTag("sign_out_button")
                ) {
                    Icon(Icons.AutoMirrored.Filled.ExitToApp, contentDescription = null)
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("تسجيل الخروج الآمن")
                }
            }
        }
    }
}

@Composable
private fun ProfileNavRow(
    icon: ImageVector,
    title: String,
    onClick: () -> Unit,
    tag: String
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(16.dp)
            .testTag(tag),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(icon, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
        Spacer(modifier = Modifier.width(12.dp))
        Text(title, style = MaterialTheme.typography.titleMedium)
    }
}

/**
 * Screen 16: Technical Support Screen (الدعم الفني)
 */
@Composable
fun SupportScreen(
    isBusy: Boolean,
    onSubmitTicket: (subject: String, message: String) -> Unit,
    onBack: () -> Unit
) {
    var subject by remember { mutableStateOf("") }
    var message by remember { mutableStateOf("") }
    var err by remember { mutableStateOf<String?>(null) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .testTag("support_screen")
    ) {
        AlHudhoriTopBar(title = "الدعم الفني", onBack = onBack)
        Column(
            modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            AdaptiveContentColumn {
                Card(shape = RoundedCornerShape(18.dp)) {
                    Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Text("إرسال تذكرة دعم أو بلاغ عملية معلقة", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                        OutlinedTextField(
                            value = subject,
                            onValueChange = { subject = it },
                            label = { Text("عنوان المشكلة (مثال: متابعة إيداع أو عملية معلقة)") },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth().testTag("support_subject_input")
                        )
                        OutlinedTextField(
                            value = message,
                            onValueChange = { message = it },
                            label = { Text("تفاصيل الطلب ورقم المرجع") },
                            minLines = 4,
                            modifier = Modifier.fillMaxWidth().testTag("support_message_input")
                        )
                        if (err != null) {
                            Text(err!!, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
                        }
                        Button(
                            onClick = {
                                if (subject.trim().length < 2 || message.trim().length < 4) {
                                    err = "يرجى كتابة العنوان والتفاصيل بشكل كافٍ"
                                } else {
                                    err = null
                                    onSubmitTicket(subject, message)
                                    subject = ""
                                    message = ""
                                }
                            },
                            enabled = !isBusy,
                            modifier = Modifier.fillMaxWidth().height(50.dp).testTag("support_submit_button")
                        ) {
                            Icon(Icons.Filled.CheckCircle, contentDescription = null)
                            Spacer(modifier = Modifier.width(8.dp))
                            Text("إرسال التذكرة")
                        }
                    }
                }
            }
        }
    }
}

/**
 * Screen 17: Help & FAQ Screen (المساعدة والأسئلة الشائعة)
 */
@Composable
fun FaqScreen(onBack: () -> Unit) {
    val faqs = listOf(
        "متى يُضاف رصيد الإيداع اليدوي؟" to "بعد التحقق المالي الفعلي من وصول الحوالة في حساب جوالي أو جيب أو ون كاش أو موبايل موني أو الكريمي واعتمادها من موظف الإيداعات. صورة الإشعار وحدها لا تكفي لمنح الرصيد.",
        "ماذا يحدث إذا انقطع الإنترنت أثناء الشحن؟" to "يستخدم النظام مفتاح منع التكرار (Idempotency) ويحجز المبلغ أولاً، وإذا أصبحت العملية معلقة لا ينتقل لمزود آخر قبل الاستعلام النهائي لمنع الشحن أو الخصم المكرر.",
        "ما الفرق بين أسعار صنعاء وعدن؟" to "يدعم النظام قوائم تسعير مستقلة بالريال اليمني لكل من صنعاء وعدن، ولا يخلط الأرصدة بين القوائم المختلفة، مع حفظ التكلفة والعمولة بتاريخ العملية.",
        "كيف أسترد مبلغ عملية فاشلة؟" to "عند تأكيد فشل العملية لدى المزود، يحرر الخادم المبلغ المحجوز ويعيده تلقائياً إلى رصيدك المتاح مع قيد استرداد في كشف الحساب."
    )
    Column(
        modifier = Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).testTag("faq_screen")
    ) {
        AlHudhoriTopBar(title = "المساعدة والأسئلة الشائعة", onBack = onBack)
        LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            items(faqs) { (q, a) ->
                AdaptiveContentColumn {
                    Card(shape = RoundedCornerShape(16.dp)) {
                        Column(modifier = Modifier.padding(16.dp)) {
                            Text(q, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.primary)
                            Spacer(modifier = Modifier.height(6.dp))
                            Text(a, style = MaterialTheme.typography.bodyMedium)
                        }
                    }
                }
            }
        }
    }
}

/**
 * Screen 18: Terms & Conditions Screen (الشروط والأحكام)
 */
@Composable
fun TermsScreen(onBack: () -> Unit) {
    Column(
        modifier = Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).testTag("terms_screen")
    ) {
        AlHudhoriTopBar(title = "الشروط والأحكام", onBack = onBack)
        Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp)) {
            AdaptiveContentColumn {
                Card(shape = RoundedCornerShape(16.dp)) {
                    Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("شروط استخدام تطبيق الحذوري – Al-Hudhori Pay", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                        Text("1. جميع المعاملات المالية والمحافظ تخضع لنظام القيد المزدوج والتدقيق المحاسبي على الخادم، ويُمنع استخدام أي وسيلة للتلاعب بالأرصدة أو تكرار الحوالات.", style = MaterialTheme.typography.bodyMedium)
                        Text("2. العميل مسؤول عن صحة رقم الهاتف المستهدف وشبكة الاتصالات المختارة قبل تأكيد الشحن.", style = MaterialTheme.typography.bodyMedium)
                        Text("3. طلبات الإيداع اليدوي تخضع للمراجعة المالية الفعلية، ويحق للإدارة رفض الطلبات المكررة أو غير المطابقة مع توثيق سبب الرفض في سجل التدقيق.", style = MaterialTheme.typography.bodyMedium)
                        Text("4. يحق لإدارة النظام إيقاف أو حظر أي حساب يثبت قيامه بأنشطة مشبوهة أو محاولات احتيال مالي.", style = MaterialTheme.typography.bodyMedium)
                    }
                }
            }
        }
    }
}

/**
 * Screen 19: Privacy Policy Screen (سياسة الخصوصية)
 */
@Composable
fun PrivacyScreen(onBack: () -> Unit) {
    Column(
        modifier = Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).testTag("privacy_screen")
    ) {
        AlHudhoriTopBar(title = "سياسة الخصوصية وحماية البيانات", onBack = onBack)
        Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp)) {
            AdaptiveContentColumn {
                Card(shape = RoundedCornerShape(16.dp)) {
                    Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("التزام الحذوري بحماية خصوصيتك", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                        Text("• لا يقوم التطبيق بتخزين كلمات مرور المحافظ الخارجية أو بيانات البطاقات البنكية.", style = MaterialTheme.typography.bodyMedium)
                        Text("• تُشفر جميع الاتصالات عبر بروتوكول HTTPS وتُحفظ كلمات المرور ورموز PIN بتجزئة تشفيرية آمنة.", style = MaterialTheme.typography.bodyMedium)
                        Text("• الوصول لصور إشعارات التحويل يتم حصراً عبر منتقي الصور الرسمي للنظام (Photo Picker) دون طلب صلاحيات تصفح التخزين الكامل.", style = MaterialTheme.typography.bodyMedium)
                        Text("• سجلات التدقيق وكشوف الحساب محفوظة للامتثال المالي والمراجعة المحاسبية ولا يمكن تعديلها من المستخدم.", style = MaterialTheme.typography.bodyMedium)
                    }
                }
            }
        }
    }
}
