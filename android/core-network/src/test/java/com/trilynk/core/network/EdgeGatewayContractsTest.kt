package com.trilynk.core.network

import org.junit.Assert.assertThrows
import org.junit.Test

class EdgeGatewayContractsTest {
    @Test
    fun rejectsPlainHttpExceptLocalhost() {
        assertThrows(IllegalArgumentException::class.java) {
            EdgeGatewayConfig(baseUrl = "http://192.168.1.10:8787")
        }
    }

    @Test
    fun allowsHttpsAndLocalhostDevelopment() {
        EdgeGatewayConfig(baseUrl = "https://core.trilynk.local")
        EdgeGatewayConfig(baseUrl = "http://127.0.0.1:8787")
    }
}
