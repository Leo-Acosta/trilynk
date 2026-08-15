# Brujula y heading

Separar device heading, norte magnetico, norte verdadero, course GPS y map
bearing. Web solo usa lectura absoluta confiable; alpha relativo no demuestra
norte. Android prefiere rotation vector, compensa rotacion y usa
GeomagneticField para declinacion.

La UI muestra fuente, precision, edad, calibracion e interferencia. Sin sensor,
brujula cartografica norte-arriba es `UNAVAILABLE`, no sensor real.

