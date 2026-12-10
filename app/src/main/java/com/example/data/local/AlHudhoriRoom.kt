package com.example.data.local

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import com.example.data.model.CatalogPackageItem
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

@Entity(tableName = "cached_packages")
data class CachedPackageEntity(
    @PrimaryKey val id: String,
    val operatorCode: String,
    val category: String,
    val period: String,
    val nameAr: String,
    val descriptionAr: String,
    val quotaLabel: String,
    val validityLabel: String,
    val priceSanaaFils: Long,
    val priceAdenFils: Long,
    val commissionFils: Long,
    val discountFils: Long,
    val featured: Boolean,
    val enabled: Boolean
) {
    fun toDomain() = CatalogPackageItem(
        id = id,
        operatorCode = operatorCode,
        category = category,
        period = period,
        nameAr = nameAr,
        descriptionAr = descriptionAr,
        quotaLabel = quotaLabel,
        validityLabel = validityLabel,
        priceSanaaFils = priceSanaaFils,
        priceAdenFils = priceAdenFils,
        commissionFils = commissionFils,
        discountFils = discountFils,
        featured = featured,
        enabled = enabled
    )

    companion object {
        fun fromDomain(pkg: CatalogPackageItem) = CachedPackageEntity(
            id = pkg.id,
            operatorCode = pkg.operatorCode,
            category = pkg.category,
            period = pkg.period,
            nameAr = pkg.nameAr,
            descriptionAr = pkg.descriptionAr,
            quotaLabel = pkg.quotaLabel,
            validityLabel = pkg.validityLabel,
            priceSanaaFils = pkg.priceSanaaFils,
            priceAdenFils = pkg.priceAdenFils,
            commissionFils = pkg.commissionFils,
            discountFils = pkg.discountFils,
            featured = pkg.featured,
            enabled = pkg.enabled
        )
    }
}

@Dao
interface CachedPackageDao {
    @Query("SELECT * FROM cached_packages WHERE enabled = 1")
    fun observeAll(): Flow<List<CachedPackageEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(items: List<CachedPackageEntity>)
}

@Database(entities = [CachedPackageEntity::class], version = 1, exportSchema = false)
abstract class AlHudhoriDatabase : RoomDatabase() {
    abstract fun cachedPackageDao(): CachedPackageDao

    companion object {
        @Volatile
        private var INSTANCE: AlHudhoriDatabase? = null

        fun getInstance(context: Context): AlHudhoriDatabase {
            return INSTANCE ?: synchronized(this) {
                INSTANCE ?: Room.databaseBuilder(
                    context.applicationContext,
                    AlHudhoriDatabase::class.java,
                    "alhudhori_cache.db"
                ).fallbackToDestructiveMigration(dropAllTables = true).build().also { INSTANCE = it }
            }
        }
    }
}

private val Context.dataStore: DataStore<Preferences> by preferencesDataStore(name = "alhudhori_prefs")

class AppPreferencesRepository(private val context: Context) {
    private val darkModeKey = booleanPreferencesKey("dark_mode_override")
    private val hasDarkOverrideKey = booleanPreferencesKey("has_dark_override")
    private val backendUrlKey = stringPreferencesKey("backend_base_url")
    private val termsAcceptedKey = booleanPreferencesKey("terms_accepted")

    val darkModeFlow: Flow<Boolean?> = context.dataStore.data.map { prefs ->
        if (prefs[hasDarkOverrideKey] == true) prefs[darkModeKey] ?: false else null
    }

    val backendUrlFlow: Flow<String> = context.dataStore.data.map { prefs ->
        prefs[backendUrlKey] ?: ""
    }

    val termsAcceptedFlow: Flow<Boolean> = context.dataStore.data.map { prefs ->
        prefs[termsAcceptedKey] ?: false
    }

    suspend fun setDarkMode(enabled: Boolean) {
        context.dataStore.edit { prefs ->
            prefs[hasDarkOverrideKey] = true
            prefs[darkModeKey] = enabled
        }
    }

    suspend fun setBackendUrl(url: String) {
        context.dataStore.edit { prefs ->
            prefs[backendUrlKey] = url.trim()
        }
    }

    suspend fun setTermsAccepted(accepted: Boolean) {
        context.dataStore.edit { prefs ->
            prefs[termsAcceptedKey] = accepted
        }
    }
}
