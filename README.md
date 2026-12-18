# Ronda · cobros logísticos

Aplicación estática para liquidar envíos con una tarifa fija por empresa y zona. Sin cuentas, backend ni servicios de IA pagos. Datos guardados en el navegador, importes en ARS.

## Ejecutar y comprobar

Requiere Node.js 18 o superior, sin dependencias de instalación.

```sh
npm run dev
npm test
npm run build
```

Servidor local: http://localhost:3000. El build genera `dist/` con los siete archivos públicos de la aplicación. `vercel.json` configura Framework Preset Other, build `npm run build` y salida `dist/`, sin funciones Node.js. `server.mjs` es exclusivamente para desarrollo local.

## Modelo de cobro

- Zonas iniciales: CABA, GBA 1, GBA 2 y GBA 3. Cada zona contiene una lista editable de comunas o localidades.
- Cada empresa tiene una tarifa fija independiente para cada zona. No se asigna una zona única a la empresa.
- Total = tarifa de la empresa para la zona de destino × cantidad entera de envíos. Cada etiqueta es un envío; el registro manual permite varias unidades.
- Una tarifa vacía significa pendiente y bloquea la liquidación. Una tarifa cero explícita se permite.
- Cada envío conserva su zona, comuna, cantidad, tarifa y total aplicados. Los cambios posteriores no recalculan el historial.

## Cargas CSV

En Empresas y Zonas y tarifas, los botones junto a Nueva empresa / Nueva zona permiten descargar plantillas, revisar un archivo y confirmar su importación. Hasta 5 MB y 5.000 filas, UTF-8, delimitado por comas o punto y coma y con soporte de campos entre comillas.

**Zonas por columnas:**

```csv
CABA,GBA 1,GBA 2,GBA 3
Palermo,Olivos,Tigre,Pilar
Retiro,Munro,Don Torcuato,Campana
```

Cada columna actualiza las comunas de la zona correspondiente. Se eliminan duplicados exactos dentro de una zona, pero se conservan las localidades presentes en distintas zonas. También admite `zona;comunas` con localidades separadas por `|` dentro de la celda.

**Empresas y tarifas:**

```csv
empresa;CABA;GBA 1;GBA 2;GBA 3;telefono
Empresa de ejemplo;1000;2000;3000;4000;
Empresa pendiente;;;;;
```

Acepta el encabezado `marca` en lugar de `empresa`, y `Zona 1`, `Zona 2`, `Zona 3` como equivalentes de GBA 1, GBA 2, GBA 3. Tarifas como `3900`, `3900,00` o `$3.900,00`. Los valores de ejemplo no son tarifas reales. Un nombre coincidente actualiza el registro conservando su identificador. Una tarifa vacía queda pendiente; una columna de zona omitida conserva su precio anterior. Omitir la columna teléfono conserva el teléfono existente y una celda vacía lo borra.

Los errores bloquean toda la importación. Las empresas no incluidas en el CSV no se eliminan. Los archivos de usuario preparados en `private-data/` están excluidos de Git y del build; no se publican tarifas ni datos privados en el código de la aplicación.

## Etiquetas y lectura de texto

1. Elegir la empresa antes de cargar las imágenes.
2. Seleccionar hasta 30 fotos de 15 MB cada una (JPG, PNG o WEBP), con una etiqueta por imagen.
3. Se procesa cada foto localmente y se crea una fila de revisión por etiqueta.
4. La aplicación busca coincidencias completas con los nombres de las localidades del catálogo. Una coincidencia única sugiere zona y comuna; destinos ambiguos o desconocidos se resuelven manualmente. No se guardan envíos sin confirmar.
5. Revisar o corregir zona, comuna, destinatario y fecha. Confirmar para aplicar la tarifa de la empresa seleccionada.

Tesseract.js 5.1.1 se descarga desde jsDelivr al seleccionar imágenes. El motor y el idioma español requieren internet para su descarga; el reconocimiento ocurre en el navegador. El código de esta app no envía las imágenes a un servidor. Las fuentes tipográficas se descargan de Google Fonts, con fuentes locales de respaldo.

La lectura actual usa localidades y revisión manual. El selector de empresa fija el contexto del lote; todavía no hay reglas especiales por diseño de etiqueta ni reconocimiento de códigos de barras. Para adaptar la extracción de destinatarios y referencias hacen falta fotos de etiquetas reales por empresa. «Pegar texto» y «Probar con un ejemplo» permiten verificar el cálculo sin imágenes.

## Liquidaciones, mensajes y respaldo

- El CSV de liquidaciones respeta los filtros activos e incluye empresa, zona, comuna, destinatario, cantidad, tarifa y total.
- Los mensajes agrupan todos los envíos registrados por empresa. No hay seguimiento de pagos ni períodos de liquidación cerrados en esta versión.
- «Enviar por Whatsapp» abre un enlace `wa.me` con número internacional y texto editado; WhatsApp y el navegador deciden si usar la app instalada o la web. El usuario confirma el envío. «Copiar» permite copiar por separado.
- Descargar respaldos JSON regularmente. Borrar los datos del navegador elimina los datos locales; no hay sincronización entre dispositivos ni entre localhost y el dominio publicado.
- La migración desde la versión anterior conserva empresas, teléfonos y cobros históricos. Las tarifas por peso o distancia se archivan como información anterior y no se convierten en precios fijos nuevos. Se conserva una copia del estado v1 en localStorage bajo `ronda-respaldo-v1`. Los respaldos antiguos siguen siendo importables.

Vercel Hobby restringe su uso a proyectos personales no comerciales: https://vercel.com/docs/plans/hobby.
