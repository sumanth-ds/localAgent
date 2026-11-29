package expo.modules.agenttools.contacts

import android.content.Context
import android.content.pm.PackageManager
import android.database.ContentObserver
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.provider.CallLog
import android.provider.ContactsContract
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.ln
import kotlin.math.max
import kotlin.math.min

data class IndexedPhone(
    val number: String,
    val normalizedDigits: String,
    val type: String,
    val label: String,
    val isPrimary: Boolean,
    val isSuperPrimary: Boolean
)

data class IndexedContact(
    val contactId: Long,
    val lookupKey: String,
    val displayName: String,
    val nicknames: List<String>,
    val relationships: List<String>,
    val phones: List<IndexedPhone>,
    val starred: Boolean,
    val timesContacted: Int,
    val lastTimeContacted: Long
)

data class ContactSearchMatch(
    val contact: IndexedContact,
    val primaryPhone: IndexedPhone,
    val matchScore: Double,
    val priorScore: Double,
    val finalScore: Double,
    val matchType: String
)

/**
 * In-memory cached index over Android ContactsContract with ContentObserver invalidation.
 */
object ContactIndexCache {
    @Volatile
    private var cachedContacts: List<IndexedContact>? = null

    @Volatile
    private var observerRegistered = false

    private val lock = Any()

    fun invalidate() {
        cachedContacts = null
    }

    fun getContacts(context: Context): List<IndexedContact> {
        ensureObserverRegistered(context)
        cachedContacts?.let { return it }

        synchronized(lock) {
            cachedContacts?.let { return it }
            val loaded = loadFromProvider(context)
            cachedContacts = loaded
            return loaded
        }
    }

    private fun ensureObserverRegistered(context: Context) {
        if (observerRegistered) return
        synchronized(lock) {
            if (observerRegistered) return
            try {
                val observer = object : ContentObserver(Handler(Looper.getMainLooper())) {
                    override fun onChange(selfChange: Boolean) {
                        invalidate()
                    }

                    override fun onChange(selfChange: Boolean, uri: Uri?) {
                        invalidate()
                    }
                }
                context.contentResolver.registerContentObserver(
                    ContactsContract.Contacts.CONTENT_URI,
                    true,
                    observer
                )
                observerRegistered = true
            } catch (_: Exception) {
                // Ignore if resolver registration is unavailable in unit test contexts
            }
        }
    }

    private fun loadFromProvider(context: Context): List<IndexedContact> {
        val hasContactsPerm = ContextCompat.checkSelfPermission(
            context,
            android.Manifest.permission.READ_CONTACTS
        ) == PackageManager.PERMISSION_GRANTED
        if (!hasContactsPerm) return emptyList()

        data class MutableContact(
            val contactId: Long,
            var lookupKey: String,
            var displayName: String,
            val nicknames: MutableList<String> = mutableListOf(),
            val relationships: MutableList<String> = mutableListOf(),
            val phones: MutableList<IndexedPhone> = mutableListOf(),
            val seenPhoneKeys: MutableSet<String> = mutableSetOf(),
            var starred: Boolean = false,
            var timesContacted: Int = 0,
            var lastTimeContacted: Long = 0L
        )

        val byContactId = LinkedHashMap<Long, MutableContact>()

        // 1. Load phone numbers and contact-level metadata
        val phoneProjection = arrayOf(
            ContactsContract.CommonDataKinds.Phone.CONTACT_ID,
            ContactsContract.CommonDataKinds.Phone.LOOKUP_KEY,
            ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
            ContactsContract.CommonDataKinds.Phone.NUMBER,
            ContactsContract.CommonDataKinds.Phone.TYPE,
            ContactsContract.CommonDataKinds.Phone.LABEL,
            ContactsContract.CommonDataKinds.Phone.IS_PRIMARY,
            ContactsContract.CommonDataKinds.Phone.IS_SUPER_PRIMARY,
            ContactsContract.CommonDataKinds.Phone.STARRED,
            ContactsContract.CommonDataKinds.Phone.TIMES_CONTACTED,
            ContactsContract.CommonDataKinds.Phone.LAST_TIME_CONTACTED
        )

        context.contentResolver.query(
            ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
            phoneProjection,
            null,
            null,
            null
        )?.use { cursor ->
            val idIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.CONTACT_ID)
            val keyIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.LOOKUP_KEY)
            val nameIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME)
            val numIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.NUMBER)
            val typeIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.TYPE)
            val labelIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.LABEL)
            val primIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.IS_PRIMARY)
            val superPrimIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.IS_SUPER_PRIMARY)
            val starredIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.STARRED)
            val timesIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.TIMES_CONTACTED)
            val lastIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.LAST_TIME_CONTACTED)

            while (cursor.moveToNext()) {
                val contactId = if (idIdx >= 0) cursor.getLong(idIdx) else -1L
                if (contactId < 0L) continue
                val name = if (nameIdx >= 0) cursor.getString(nameIdx) ?: "Contact" else "Contact"
                val phone = if (numIdx >= 0) cursor.getString(numIdx) ?: "" else ""
                val lookupKey = if (keyIdx >= 0) cursor.getString(keyIdx) ?: "" else ""
                val rawType = if (typeIdx >= 0) cursor.getInt(typeIdx) else ContactsContract.CommonDataKinds.Phone.TYPE_OTHER
                val customLabel = if (labelIdx >= 0) cursor.getString(labelIdx) ?: "" else ""
                val phoneType = ContactsContract.CommonDataKinds.Phone.getTypeLabel(
                    context.resources,
                    rawType,
                    customLabel
                ).toString()
                val isPrimary = primIdx >= 0 && cursor.getInt(primIdx) != 0
                val isSuperPrimary = superPrimIdx >= 0 && cursor.getInt(superPrimIdx) != 0
                val starred = starredIdx >= 0 && cursor.getInt(starredIdx) != 0
                val timesContacted = if (timesIdx >= 0) cursor.getInt(timesIdx) else 0
                val lastContacted = if (lastIdx >= 0) cursor.getLong(lastIdx) else 0L

                val entry = byContactId.getOrPut(contactId) {
                    MutableContact(
                        contactId = contactId,
                        lookupKey = lookupKey,
                        displayName = name,
                        starred = starred,
                        timesContacted = timesContacted,
                        lastTimeContacted = lastContacted
                    )
                }

                val digits = phone.replace(Regex("[^0-9]"), "")
                val dedupeKey = if (digits.length >= 10) digits.takeLast(10) else digits
                if (dedupeKey.isNotEmpty() && !entry.seenPhoneKeys.contains(dedupeKey)) {
                    entry.seenPhoneKeys.add(dedupeKey)
                    entry.phones.add(
                        IndexedPhone(
                            number = phone,
                            normalizedDigits = dedupeKey,
                            type = phoneType,
                            label = customLabel,
                            isPrimary = isPrimary,
                            isSuperPrimary = isSuperPrimary
                        )
                    )
                }
            }
        }

        // 2. Load explicit Nickname and Relation rows from ContactsContract.Data
        try {
            val dataProjection = arrayOf(
                ContactsContract.Data.CONTACT_ID,
                ContactsContract.Data.MIMETYPE,
                ContactsContract.Data.DATA1,
                ContactsContract.CommonDataKinds.Relation.TYPE,
                ContactsContract.CommonDataKinds.Relation.LABEL
            )
            val selection = "${ContactsContract.Data.MIMETYPE} IN (?, ?)"
            val selectionArgs = arrayOf(
                ContactsContract.CommonDataKinds.Nickname.CONTENT_ITEM_TYPE,
                ContactsContract.CommonDataKinds.Relation.CONTENT_ITEM_TYPE
            )
            context.contentResolver.query(
                ContactsContract.Data.CONTENT_URI,
                dataProjection,
                selection,
                selectionArgs,
                null
            )?.use { cursor ->
                val idIdx = cursor.getColumnIndex(ContactsContract.Data.CONTACT_ID)
                val mimeIdx = cursor.getColumnIndex(ContactsContract.Data.MIMETYPE)
                val data1Idx = cursor.getColumnIndex(ContactsContract.Data.DATA1)
                val relTypeIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Relation.TYPE)
                val relLabelIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Relation.LABEL)

                while (cursor.moveToNext()) {
                    val contactId = if (idIdx >= 0) cursor.getLong(idIdx) else -1L
                    val entry = byContactId[contactId] ?: continue
                    val mime = if (mimeIdx >= 0) cursor.getString(mimeIdx) ?: "" else ""
                    val value = if (data1Idx >= 0) cursor.getString(data1Idx)?.trim() ?: "" else ""

                    if (mime == ContactsContract.CommonDataKinds.Nickname.CONTENT_ITEM_TYPE) {
                        if (value.isNotEmpty() && !entry.nicknames.contains(value)) {
                            entry.nicknames.add(value)
                        }
                    } else if (mime == ContactsContract.CommonDataKinds.Relation.CONTENT_ITEM_TYPE) {
                        if (value.isNotEmpty() && !entry.relationships.contains(value)) {
                            entry.relationships.add(value)
                        }
                        val relType = if (relTypeIdx >= 0) cursor.getInt(relTypeIdx) else ContactsContract.CommonDataKinds.Relation.TYPE_CUSTOM
                        val relCustom = if (relLabelIdx >= 0) cursor.getString(relLabelIdx) ?: "" else ""
                        val relLabel = ContactsContract.CommonDataKinds.Relation.getTypeLabel(
                            context.resources,
                            relType,
                            relCustom
                        ).toString().trim()
                        if (relLabel.isNotEmpty() && !entry.relationships.contains(relLabel)) {
                            entry.relationships.add(relLabel)
                        }
                    }
                }
            }
        } catch (_: Exception) {
            // Optional metadata enrichment; never fail contact indexing if Data query errors
        }

        return byContactId.values.map {
            IndexedContact(
                contactId = it.contactId,
                lookupKey = it.lookupKey,
                displayName = it.displayName,
                nicknames = it.nicknames,
                relationships = it.relationships,
                phones = it.phones,
                starred = it.starred,
                timesContacted = it.timesContacted,
                lastTimeContacted = it.lastTimeContacted
            )
        }
    }

    fun search(context: Context, rawQuery: String, limit: Int = 20): List<ContactSearchMatch> {
        val contacts = getContacts(context)
        if (contacts.isEmpty()) return emptyList()

        val callLogRecency = loadCallLogRecency(context)
        val nowMs = System.currentTimeMillis()

        if (rawQuery.isBlank()) {
            return contacts.take(limit).mapNotNull { contact ->
                val primary = contact.phones.firstOrNull { it.isSuperPrimary }
                    ?: contact.phones.firstOrNull { it.isPrimary }
                    ?: contact.phones.firstOrNull()
                    ?: return@mapNotNull null
                val prior = computePriorScore(contact, callLogRecency, nowMs)
                ContactSearchMatch(contact, primary, 1.0, prior, 0.85 + 0.15 * prior, "all")
            }
        }

        val matches = mutableListOf<ContactSearchMatch>()
        for (contact in contacts) {
            val primary = contact.phones.firstOrNull { it.isSuperPrimary }
                ?: contact.phones.firstOrNull { it.isPrimary }
                ?: contact.phones.firstOrNull()
                ?: continue

            val (matchScore, matchType) = scoreContact(contact, rawQuery)
            if (matchScore < 0.40) continue

            val priorScore = computePriorScore(contact, callLogRecency, nowMs)
            val finalScore = 0.85 * matchScore + 0.15 * priorScore

            matches.add(
                ContactSearchMatch(
                    contact = contact,
                    primaryPhone = primary,
                    matchScore = matchScore,
                    priorScore = priorScore,
                    finalScore = finalScore,
                    matchType = matchType
                )
            )
        }

        matches.sortByDescending { it.finalScore }
        return matches.take(limit)
    }

    fun toJsonArray(matches: List<ContactSearchMatch>): JSONArray {
        val arr = JSONArray()
        for (item in matches) {
            val phonesJson = JSONArray()
            for (p in item.contact.phones) {
                phonesJson.put(
                    JSONObject().apply {
                        put("number", p.number)
                        put("type", p.type)
                        put("label", p.label)
                        put("isPrimary", p.isPrimary)
                        put("isSuperPrimary", p.isSuperPrimary)
                    }
                )
            }
            arr.put(
                JSONObject().apply {
                    put("name", item.contact.displayName)
                    put("phone", item.primaryPhone.number)
                    put("contactId", item.contact.contactId)
                    put("lookupKey", item.contact.lookupKey)
                    put("phoneType", item.primaryPhone.type)
                    put("phoneLabel", item.primaryPhone.label)
                    put("matchType", item.matchType)
                    put("matchScore", item.matchScore)
                    put("priorScore", item.priorScore)
                    put("score", (item.finalScore * 1000).toInt())
                    put("nicknames", JSONArray(item.contact.nicknames))
                    put("relationships", JSONArray(item.contact.relationships))
                    put("phones", phonesJson)
                }
            )
        }
        return arr
    }

    private fun loadCallLogRecency(context: Context): Map<String, Int> {
        val hasCallLogPerm = ContextCompat.checkSelfPermission(
            context,
            android.Manifest.permission.READ_CALL_LOG
        ) == PackageManager.PERMISSION_GRANTED
        if (!hasCallLogPerm) return emptyMap()

        val callRank = mutableMapOf<String, Int>()
        try {
            val callProj = arrayOf(CallLog.Calls.NUMBER, CallLog.Calls.DATE)
            context.contentResolver.query(
                CallLog.Calls.CONTENT_URI,
                callProj,
                null,
                null,
                "${CallLog.Calls.DATE} DESC LIMIT 50"
            )?.use { cursor ->
                val numberIdx = cursor.getColumnIndex(CallLog.Calls.NUMBER)
                var rank = 1
                while (cursor.moveToNext()) {
                    val num = if (numberIdx >= 0) cursor.getString(numberIdx) ?: "" else ""
                    val digits = num.replace(Regex("[^0-9]"), "")
                    val key = if (digits.length >= 10) digits.takeLast(10) else digits
                    if (key.length >= 7 && !callRank.containsKey(key)) {
                        callRank[key] = rank++
                    }
                }
            }
        } catch (_: Exception) {}
        return callRank
    }

    private fun computePriorScore(
        contact: IndexedContact,
        callLogRecency: Map<String, Int>,
        nowMs: Long
    ): Double {
        var prior = 0.0
        if (contact.starred) prior += 0.45

        if (contact.timesContacted > 0) {
            val freqNorm = min(1.0, ln((contact.timesContacted + 1).toDouble()) / ln(50.0))
            prior += 0.25 * freqNorm
        }

        if (contact.lastTimeContacted > 0L) {
            val daysAgo = max(0.0, (nowMs - contact.lastTimeContacted).toDouble() / 86_400_000.0)
            val recency = max(0.0, 1.0 - daysAgo / 30.0)
            prior += 0.15 * recency
        }

        val bestCallRank = contact.phones.mapNotNull { callLogRecency[it.normalizedDigits] }.minOrNull()
        if (bestCallRank != null) {
            val callRecency = max(0.0, 1.0 - (bestCallRank - 1) / 50.0)
            prior += 0.15 * callRecency
        }

        return min(1.0, max(0.0, prior))
    }
}

internal fun normalizeContactQuery(str: String): String {
    return str.lowercase()
        .replace(Regex("[^a-z0-9\\s]"), " ")
        .replace(Regex("\\s+"), " ")
        .trim()
}

internal fun indianPhoneticKey(str: String): String {
    val norm = normalizeContactQuery(str)
    if (norm.isEmpty()) return ""
    return norm
        .replace("ph", "f")
        .replace("kh", "k")
        .replace("gh", "g")
        .replace("jh", "j")
        .replace("th", "t")
        .replace("dh", "d")
        .replace("bh", "b")
        .replace("sh", "s")
        .replace(Regex("c(?=[iey])"), "s")
        .replace("ch", "c")
        .replace("c", "k")
        .replace("q", "k")
        .replace("x", "ks")
        .replace("aa", "a")
        .replace("ee", "i")
        .replace("oo", "u")
        .replace("ou", "u")
        .replace("y", "i")
        .replace("w", "v")
        // Drop medial/trailing 'h' (e.g. Rahul -> Raul, Sumanth -> Sumant)
        .replace(Regex("(?<=\\S)h"), "")
        .replace(Regex("([a-z])\\1+"), "$1")
        .replace(Regex("\\s+"), "")
        .trim()
}

internal fun scoreContact(contact: IndexedContact, rawQuery: String): Pair<Double, String> {
    var bestScore = scoreNameSimilarity(contact.displayName, rawQuery)
    for (nick in contact.nicknames) {
        val nickScore = scoreNameSimilarity(nick, rawQuery)
        if (nickScore.first > bestScore.first) {
            bestScore = (nickScore.first * 0.98) to if (nickScore.second == "exact") "exact" else "fuzzy"
        }
    }
    for (rel in contact.relationships) {
        val relScore = scoreNameSimilarity(rel, rawQuery)
        if (relScore.first > bestScore.first) {
            bestScore = (relScore.first * 0.96) to if (relScore.second == "exact") "exact" else "fuzzy"
        }
    }
    return bestScore
}

internal fun scoreNameSimilarity(candidateName: String, rawQuery: String): Pair<Double, String> {
    val qNorm = normalizeContactQuery(rawQuery).replace(Regex("^(?:my|to)\\s+"), "").trim()
    val nameNorm = normalizeContactQuery(candidateName)
    if (qNorm.isEmpty() || nameNorm.isEmpty()) return 0.0 to "none"

    if (nameNorm == qNorm) return 1.0 to "exact"

    val qCollapsed = qNorm.replace(" ", "")
    val nameCollapsed = nameNorm.replace(" ", "")
    if (nameCollapsed == qCollapsed) return 0.97 to "exact"

    val qPhone = indianPhoneticKey(qNorm)
    val namePhone = indianPhoneticKey(nameNorm)
    if (qPhone.isNotEmpty() && namePhone == qPhone) return 0.94 to "phonetic"

    val nameTokens = nameNorm.split(" ").filter { it.isNotEmpty() }
    val qTokens = qNorm.split(" ").filter { it.isNotEmpty() }

    if (qTokens.size == 1) {
        if (nameTokens.isNotEmpty() && nameTokens[0] == qNorm) return 0.90 to "token"
        if (nameTokens.isNotEmpty() && indianPhoneticKey(nameTokens[0]) == qPhone) return 0.87 to "phonetic_token"
        if (nameTokens.any { it == qNorm }) return 0.84 to "token"
        if (nameTokens.any { indianPhoneticKey(it) == qPhone }) return 0.80 to "phonetic_token"
        if (nameTokens.isNotEmpty() && nameTokens[0].startsWith(qNorm)) return 0.78 to "partial"

        var bestFuzzy = 0.0
        for (token in nameTokens) {
            val maxLen = max(token.length, qNorm.length)
            val editSim = if (maxLen > 0) 1.0 - (contactLevenshtein(token, qNorm).toDouble() / maxLen) else 0.0
            val tPhone = indianPhoneticKey(token)
            val phoneMax = max(tPhone.length, qPhone.length)
            val phoneSim = if (phoneMax > 0) 1.0 - (contactLevenshtein(tPhone, qPhone).toDouble() / phoneMax) else 0.0
            val combined = max(editSim, phoneSim * 0.96)
            if (combined > bestFuzzy) bestFuzzy = combined
        }
        if (bestFuzzy >= 0.72) return (bestFuzzy * 0.92) to "fuzzy"
        if (nameNorm.contains(qNorm) || nameCollapsed.contains(qCollapsed)) return 0.60 to "partial"
        return 0.0 to "none"
    }

    var tokenSum = 0.0
    for (qt in qTokens) {
        val qtPhone = indianPhoneticKey(qt)
        var bestTok = 0.0
        for (nt in nameTokens) {
            val tokScore = when {
                nt == qt -> 1.0
                qtPhone.isNotEmpty() && indianPhoneticKey(nt) == qtPhone -> 0.94
                nt.startsWith(qt) -> 0.85
                else -> {
                    val maxLen = max(nt.length, qt.length)
                    val editSim = if (maxLen > 0) 1.0 - (contactLevenshtein(nt, qt).toDouble() / maxLen) else 0.0
                    if (editSim >= 0.72) editSim * 0.90 else 0.0
                }
            }
            if (tokScore > bestTok) bestTok = tokScore
        }
        tokenSum += bestTok
    }

    val avg = tokenSum / qTokens.size
    return if (avg >= 0.65) avg to "multi_token" else 0.0 to "none"
}

internal fun contactLevenshtein(s1: String, s2: String): Int {
    if (s1 == s2) return 0
    if (s1.isEmpty()) return s2.length
    if (s2.isEmpty()) return s1.length
    val d = Array(s1.length + 1) { IntArray(s2.length + 1) }
    for (i in 0..s1.length) d[i][0] = i
    for (j in 0..s2.length) d[0][j] = j
    for (i in 1..s1.length) {
        for (j in 1..s2.length) {
            val cost = if (s1[i - 1] == s2[j - 1]) 0 else 1
            d[i][j] = minOf(
                d[i - 1][j] + 1,
                d[i][j - 1] + 1,
                d[i - 1][j - 1] + cost
            )
        }
    }
    return d[s1.length][s2.length]
}
