package com.trilynk.module.audio

import com.trilynk.core.network.TransportType
import org.junit.Assert.assertTrue
import org.junit.Test

class MediaTransportPolicyTest {
    @Test
    fun rejectsPttOverLora() {
        val result = MediaTransportPolicy.validate(
            MediaSessionRequest(
                kind = MediaKind.PTT_AUDIO,
                operatorId = "operator-1",
                transportType = TransportType.LORA,
            ),
        )

        assertTrue(result is MediaPolicyResult.Rejected)
    }

    @Test
    fun acceptsPttOverIp() {
        val result = MediaTransportPolicy.validate(
            MediaSessionRequest(
                kind = MediaKind.PTT_AUDIO,
                operatorId = "operator-1",
                transportType = TransportType.HALOW_IP,
            ),
        )

        assertTrue(result is MediaPolicyResult.Accepted)
    }
}
