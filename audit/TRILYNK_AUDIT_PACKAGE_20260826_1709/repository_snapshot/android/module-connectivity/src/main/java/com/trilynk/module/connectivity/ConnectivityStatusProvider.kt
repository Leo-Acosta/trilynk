package com.trilynk.module.connectivity

import com.trilynk.core.network.SimulatedTransports
import com.trilynk.core.network.TransportState

class ConnectivityStatusProvider {
    fun currentTransports(): List<TransportState> = SimulatedTransports.defaults()
}
