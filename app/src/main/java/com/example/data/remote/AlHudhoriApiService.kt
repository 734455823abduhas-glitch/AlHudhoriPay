package com.example.data.remote

import com.squareup.moshi.JsonClass
import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import okhttp3.OkHttpClient
import retrofit2.Retrofit
import retrofit2.converter.moshi.MoshiConverterFactory
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.Header
import retrofit2.http.POST
import java.util.concurrent.TimeUnit

@JsonClass(generateAdapter = true)
data class HealthResponse(
    val status: String = "",
    val service: String = "",
    val ledgerHealthy: Boolean = false
)

@JsonClass(generateAdapter = true)
data class BackendRechargeRequest(
    val operatorCode: String,
    val targetPhone: String,
    val packageId: String? = null,
    val customAmountYer: Double? = null,
    val pin: String? = null,
    val idempotencyKey: String
)

@JsonClass(generateAdapter = true)
data class BackendOrderDto(
    val id: String = "",
    val reference_no: String = "",
    val status: String = "",
    val total_charged_fils: Long = 0L,
    val failure_reason: String? = null
)

@JsonClass(generateAdapter = true)
data class BackendOrderEnvelope(
    val order: BackendOrderDto = BackendOrderDto()
)

interface AlHudhoriApiService {
    @GET("api/health")
    suspend fun getHealth(): HealthResponse

    @POST("api/recharge/execute")
    suspend fun executeRecharge(
        @Header("Authorization") bearerToken: String,
        @Header("Idempotency-Key") idempotencyKey: String,
        @Body body: BackendRechargeRequest
    ): BackendOrderEnvelope
}

object AlHudhoriApiFactory {
    private val moshi: Moshi = Moshi.Builder()
        .addLast(KotlinJsonAdapterFactory())
        .build()

    private val client: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .build()

    fun create(baseUrl: String): AlHudhoriApiService? {
        val normalized = baseUrl.trim().let { if (it.endsWith("/")) it else "$it/" }
        if (!normalized.startsWith("https://") && !normalized.startsWith("http://10.0.2.2") && !normalized.startsWith("http://127.0.0.1")) {
            return null
        }
        return Retrofit.Builder()
            .baseUrl(normalized)
            .client(client)
            .addConverterFactory(MoshiConverterFactory.create(moshi))
            .build()
            .create(AlHudhoriApiService::class.java)
    }
}
