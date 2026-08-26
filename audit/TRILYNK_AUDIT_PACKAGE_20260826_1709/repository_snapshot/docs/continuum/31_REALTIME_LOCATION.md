# Ubicacion en tiempo real

Web usa `watchPosition`, una suscripcion por sesion, muestra precision/edad y
limpia al detener/cerrar. Modos: LIBRE, CENTRAR, SEGUIR y RUMBO_ARRIBA. Pan
suspende seguimiento sin apagar GPS.

Android debe usar LocationManager/GNSS tras datasource, sin Google Play
Services obligatorio. Background solo con necesidad y gate humano.

Estado: codigo y tests disponibles; movimiento, stale, consumo y lifecycle
fisico permanecen `REAL_UNVERIFIED`.

