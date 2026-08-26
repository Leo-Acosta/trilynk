package com.trilynk.core.model

data class OperationResult(
    val marker: Marker,
    val cotXml: String,
    val outboxId: String,
    val transportId: String?,
    val message: String,
)
