package expo.modules.agenttools.accessibility

import java.util.Locale
import kotlin.math.max

data class UIMatchCandidate(
    val node: NormalizedUINode,
    val confidence: Float,
    val matchType: String,
    val matchedField: String
)

object FastUIMatcher {

    fun matchTarget(target: String, nodes: List<NormalizedUINode>): List<UIMatchCandidate> {
        val cleanTarget = target.trim()
        if (cleanTarget.isEmpty() || nodes.isEmpty()) return emptyList()

        val normalizedTarget = normalizeString(cleanTarget)
        val candidates = mutableListOf<UIMatchCandidate>()

        for (node in nodes) {
            val nodeText = node.text.trim()
            val nodeDesc = node.contentDescription.trim()
            val nodeResId = node.resourceId.substringAfterLast(":id/").trim()

            // 1. Exact Match (Score 1.0)
            if (nodeText == cleanTarget) {
                candidates.add(UIMatchCandidate(node, 1.0f, "EXACT", "text"))
                continue
            }
            if (nodeDesc == cleanTarget) {
                candidates.add(UIMatchCandidate(node, 1.0f, "EXACT", "contentDescription"))
                continue
            }

            // 2. Case-Insensitive Match (Score 0.95)
            if (nodeText.equals(cleanTarget, ignoreCase = true)) {
                candidates.add(UIMatchCandidate(node, 0.95f, "CASE_INSENSITIVE", "text"))
                continue
            }
            if (nodeDesc.equals(cleanTarget, ignoreCase = true)) {
                candidates.add(UIMatchCandidate(node, 0.95f, "CASE_INSENSITIVE", "contentDescription"))
                continue
            }
            if (nodeResId.equals(cleanTarget, ignoreCase = true)) {
                candidates.add(UIMatchCandidate(node, 0.90f, "RESOURCE_ID", "resourceId"))
                continue
            }

            // 3. Normalized Match (Score 0.90)
            val normText = normalizeString(nodeText)
            val normDesc = normalizeString(nodeDesc)
            val normResId = normalizeString(nodeResId)

            if (normText.isNotEmpty() && normText == normalizedTarget) {
                candidates.add(UIMatchCandidate(node, 0.90f, "NORMALIZED", "text"))
                continue
            }
            if (normDesc.isNotEmpty() && normDesc == normalizedTarget) {
                candidates.add(UIMatchCandidate(node, 0.90f, "NORMALIZED", "contentDescription"))
                continue
            }

            // 4. Substring / Prefix / Suffix Match (Score 0.80 - 0.85)
            if (normText.contains(normalizedTarget) || normalizedTarget.contains(normText) && normText.length > 2) {
                val ratio = minOf(normText.length, normalizedTarget.length).toFloat() / max(normText.length, normalizedTarget.length)
                val score = 0.75f + (ratio * 0.12f)
                candidates.add(UIMatchCandidate(node, score, "SUBSTRING", "text"))
                continue
            }
            if (normDesc.contains(normalizedTarget) || normalizedTarget.contains(normDesc) && normDesc.length > 2) {
                val ratio = minOf(normDesc.length, normalizedTarget.length).toFloat() / max(normDesc.length, normalizedTarget.length)
                val score = 0.75f + (ratio * 0.12f)
                candidates.add(UIMatchCandidate(node, score, "SUBSTRING", "contentDescription"))
                continue
            }
            if (normResId.contains(normalizedTarget)) {
                candidates.add(UIMatchCandidate(node, 0.78f, "SUBSTRING_RES_ID", "resourceId"))
                continue
            }

            // 5. Fuzzy Match (Levenshtein Distance)
            val textSim = calculateSimilarity(normalizedTarget, normText)
            val descSim = calculateSimilarity(normalizedTarget, normDesc)
            val bestSim = maxOf(textSim, descSim)

            if (bestSim >= 0.65f) {
                val field = if (textSim >= descSim) "text" else "contentDescription"
                candidates.add(UIMatchCandidate(node, bestSim * 0.85f, "FUZZY", field))
            }
        }

        // Apply contextual ranking: prioritize clickable and enabled nodes
        return candidates.map { candidate ->
            var adjustedConfidence = candidate.confidence
            if (candidate.node.isClickable) adjustedConfidence += 0.05f
            if (candidate.node.isEnabled) adjustedConfidence += 0.02f
            if (candidate.node.depth < 5) adjustedConfidence += 0.02f
            candidate.copy(confidence = adjustedConfidence.coerceIn(0.0f, 1.0f))
        }.sortedByDescending { it.confidence }
    }

    private fun normalizeString(input: String): String {
        return input.lowercase(Locale.ROOT)
            .replace(Regex("[^a-z0-9]"), "")
            .trim()
    }

    fun calculateSimilarity(s1: String, s2: String): Float {
        if (s1.isEmpty() || s2.isEmpty()) return 0.0f
        if (s1 == s2) return 1.0f

        val dist = levenshteinDistance(s1, s2)
        val maxLen = max(s1.length, s2.length)
        return 1.0f - (dist.toFloat() / maxLen.toFloat())
    }

    private fun levenshteinDistance(lhs: CharSequence, rhs: CharSequence): Int {
        var prev = IntArray(rhs.length + 1) { it }
        var curr = IntArray(rhs.length + 1)

        for (i in 0 until lhs.length) {
            curr[0] = i + 1
            for (j in 0 until rhs.length) {
                val cost = if (lhs[i] == rhs[j]) 0 else 1
                curr[j + 1] = minOf(
                    curr[j] + 1,       // insertion
                    prev[j + 1] + 1,   // deletion
                    prev[j] + cost     // substitution
                )
            }
            val temp = prev
            prev = curr
            curr = temp
        }
        return prev[rhs.length]
    }
}
