# REACTION TIME F1

Juego web multijugador de reacción con salida estilo F1. No requiere cuentas: los jugadores entran con un nombre y un código de sala.

## Ejecutar en tu ordenador

Necesitas Node.js 18 o superior.

```bash
npm install
npm start
```

Abre `http://localhost:3000`. Para probar el multijugador en una misma red, otros dispositivos pueden entrar usando la IP local del ordenador que ejecuta el servidor y el puerto `3000`.

## Publicarlo para jugar por Internet

Este proyecto necesita un servidor Node.js que admita conexiones WebSocket/Socket.IO. Sube la carpeta a un servicio de alojamiento compatible con Node.js, configura el comando de inicio `npm start` y usa la URL HTTPS pública que te proporcione.

## Funciones

- Hasta 12 jugadores por sala, sin registro ni contraseña.
- Código de sala para invitar a amigos.
- Cinco luces rojas y apagado aleatorio.
- Salidas falsas detectadas.
- Clasificación por ronda y campeonato acumulado.
- Puntuación por ronda: 25, 18, 15, 12, 10, 8, 6, 4, 2 y 1 puntos.
- El servidor determina el momento de salida y registra los tiempos.

## Nota sobre precisión

Las mediciones por Internet incluyen latencia de red; es un juego de competición casual, no un instrumento de medición oficial. Las salas viven en memoria: si se reinicia el servidor, se cierran las partidas.
