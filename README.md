# Simulador de Cuestionarios

Next.js (App Router) + TypeScript + Tailwind CSS. Todo se procesa en el navegador: no hay base de datos ni backend.

## Qué hace

- Lee la revisión de intentos de Moodle en PDF (o texto pegado) y extrae solo las preguntas, sus literales y la respuesta correcta.
- Detecta la respuesta por la palomita verde de Moodle; si no hay, por el puntaje (2.00 / 0.00), por el texto "The correct answer is" o cruzando los distintos intentos.
- Descarta títulos, encabezados, pies de página y explicaciones.
- Elimina preguntas repetidas: genera exactamente las preguntas únicas del documento.
- Dos modos: práctica (puede repetir y retroceder) y examen (un intento, sin retroceso).
- Puntaje en vivo, resultado final, descarga en PDF y repetición de las falladas.

## Formato del texto pegado

```
1. ¿Pregunta de ejemplo?
A) Opción uno
B) Opción dos (respuesta)
C) Opción tres
```

La opción con la palabra "respuesta" (con o sin paréntesis, en mayúscula o minúscula) es la correcta. Se aceptan `A)`, `A.`, `a)` y 3 o 4 opciones.

## Estructura

```
public/pdf.worker.min.mjs   worker de pdfjs-dist
public/ejemplo.txt          texto de ejemplo
scripts/                    herramientas de prueba del lector de PDF
src/app/                    layout, estilos y página
src/components/             pantallas (carga, revisión, configuración, quiz, resultado)
src/lib/pdfReader.ts        lectura del PDF por posición (opciones, íconos, explicaciones)
src/lib/parseMoodle.ts      interpretación de la revisión de Moodle
src/lib/parseText.ts        texto pegado y selección de formato
src/lib/merge.ts            duplicados y resolución de la respuesta entre intentos
src/lib/storage.ts          capa de datos aislada (sessionStorage; lista para una base de datos futura)
```

## Ejecutar en local

```bash
npm install
npm run dev        # http://localhost:3000
npm run build      # compilación de producción
```

## Desplegar en Vercel

1. Sube la carpeta a un repositorio de GitHub.
2. En vercel.com, "Add New > Project" e importa el repositorio.
3. No requiere variables de entorno. Pulsa "Deploy".

## Probar el lector con un PDF (opcional)

```bash
node scripts/extract.mjs "archivo.pdf" /tmp/items.json
npx tsx scripts/probar-pdf.ts
```
