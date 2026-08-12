package com.trilynk.core.database

import android.content.Context
import com.trilynk.core.network.MessageEnvelope
import com.trilynk.core.network.MessagePriority
import java.time.Instant

interface OutboxRepository {
    fun enqueue(envelope: MessageEnvelope): String
    fun loadPending(): List<MessageEnvelope>
    fun loadPending(now: Instant): List<MessageEnvelope>
    fun markAttempt(envelopeId: String, transportId: String, detail: String)
}

class FileOutboxRepository(context: Context) : OutboxRepository {
    private val pendingFile = context.filesDir.resolve("outbox.tsv")
    private val receiptsFile = context.filesDir.resolve("outbox-receipts.tsv")

    override fun enqueue(envelope: MessageEnvelope): String {
        pendingFile.appendText(encode(envelope) + "\n")
        return envelope.id
    }

    override fun loadPending(): List<MessageEnvelope> {
        if (!pendingFile.exists()) return emptyList()
        return pendingFile.readLines().filter { it.isNotBlank() }.mapNotNull { row ->
            runCatching { decode(row) }.getOrNull()
        }
    }

    override fun loadPending(now: Instant): List<MessageEnvelope> = loadPending().filterNot { it.isExpired(now) }

    override fun markAttempt(envelopeId: String, transportId: String, detail: String) {
        receiptsFile.appendText(
            listOf(envelopeId, transportId, detail, Instant.now().toString())
                .joinToString("\t") { it.replace("\t", " ") } + "\n",
        )
    }

    private fun encode(envelope: MessageEnvelope): String = listOf(
        envelope.id,
        envelope.contentType,
        envelope.priority.name,
        envelope.createdAt.toString(),
        envelope.expiresAt.toString(),
        envelope.payload.replace("\t", " ").replace("\n", ""),
    ).joinToString("\t")

    private fun decode(row: String): MessageEnvelope {
        val parts = row.split("\t")
        require(parts.size >= 6) { "invalid outbox row" }
        return MessageEnvelope(
            id = parts[0],
            contentType = parts[1],
            priority = MessagePriority.valueOf(parts[2]),
            createdAt = Instant.parse(parts[3]),
            expiresAt = Instant.parse(parts[4]),
            payload = parts.drop(5).joinToString("\t"),
        )
    }
}
