# Ronda · cobros logísticos

Aplicación estática para liquidar envíos con una tarifa fija por empresa y zona. Sin cuentas, backend ni servicios de IA pagos. Datos guardados en el navegador, importes en ARS.

## Ejecutar y comprobar

Requiere Node.js 18 o superior, sin dependencias de instalación.

```sh
npm run dev
npm test
npm run build
```

Servidor local: http://localhost:3000. El build genera `dist/` con los nueve archivos públicos de la aplicación. `vercel.json` configura Framework Preset Other, build `npm run build` y salida `dist/`, sin funciones Node.js. `server.mjs` es exclusivamente para desarrollo local.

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

## Zonas en listado y columnas

Zonas muestra una tabla de localidades ordenada inicialmente de A a Z. Permite buscar localidades, filtrar por zona, ordenar por los encabezados Localidad y Zona, invertir A/Z y alternar a columnas por zona. Los controles de gestión de cada zona conservan la edición y eliminación anteriores.

## Etiquetas y lectura de texto

1. Elegir opcionalmente la empresa del lote como referencia. Sin selección se intenta detectar la marca impresa.
2. Seleccionar hasta 30 fotos de 15 MB cada una (JPG, PNG o WEBP), con una etiqueta por imagen.
3. El lector busca la región de papel, normaliza el contraste y prueba las cuatro orientaciones. Compara distintos modos de lectura, la foto completa y una versión de contraste adaptativo; si la lectura es débil prueba también inclinaciones de ±12°. Combina los campos complementarios de lecturas con la misma orientación.
4. La revisión muestra empresa, destinatario, dirección, referencia, zona, comuna y tarifa. El texto OCR y la foto quedan dentro de detalles opcionales, no como información principal.
5. Se prioriza la sección Dirección de entrega o Localidad, separándola de la cobertura comercial como «envío CABA y GBA». CABA y Capital Federal identifican la zona aunque no se lea un barrio. Las localidades repetidas o los resultados contradictorios requieren selección manual. Una coincidencia con una errata de un carácter se presenta como sugerencia para revisar.
6. La marca se identifica por nombre, nombres alternativos configurables en la empresa o dominio propio impreso. Si no está impresa, se usa la empresa elegida explícitamente para el lote. Si se lee una marca desconocida o contradictoria no se le asigna automáticamente la tarifa de otra empresa.
7. El usuario verifica los campos antes de confirmar. El total usa la tarifa fija de la empresa y zona seleccionadas; el valor «Cobrar» y las cantidades de productos impresas no cambian la tarifa. Un tarifario detectado como tal no se procesa como envío y puede quitarse del lote.

Tesseract.js 5.1.1 se descarga desde jsDelivr al seleccionar imágenes. El motor y el idioma español requieren internet para su descarga; el reconocimiento ocurre en el navegador. El código de esta app no envía las imágenes a un servidor. Las fuentes tipográficas se descargan de Google Fonts, con fuentes locales de respaldo.

El OCR no garantiza la lectura de texto borroso, reflejos u oculto. Las direcciones y zonas se revisan manualmente antes de liquidar. No usa geocodificación externa ni adivina una empresa sin marca o precio en el catálogo. Las fotos y datos reales usados para probar se mantienen fuera de Git y del build.

## Liquidaciones, mensajes y respaldo

- El CSV de liquidaciones respeta los filtros activos e incluye empresa, zona, comuna, destinatario, cantidad, tarifa y total.
- Los mensajes agrupan todos los envíos registrados por empresa. No hay seguimiento de pagos ni períodos de liquidación cerrados en esta versión.
- «Enviar por Whatsapp» abre un enlace `wa.me` con número internacional y texto editado; WhatsApp y el navegador deciden si usar la app instalada o la web. El usuario confirma el envío. «Copiar» permite copiar por separado.
- Descargar respaldos JSON regularmente. Borrar los datos del navegador elimina los datos locales; no hay sincronización entre dispositivos ni entre localhost y el dominio publicado.
- La migración desde la versión anterior conserva empresas, teléfonos y cobros históricos. Las tarifas por peso o distancia se archivan como información anterior y no se convierten en precios fijos nuevos. Se conserva una copia del estado v1 en localStorage bajo `ronda-respaldo-v1`. Los respaldos antiguos siguen siendo importables.

Vercel Hobby restringe su uso a proyectos personales no comerciales: https://vercel.com/docs/plans/hobby.

## Paquetes de Mercado Libre

La casilla «Paquetes de Mercado Libre» clasifica el lote de fotos antes de leerlo. La revisión permite corregir el origen por etiqueta si el lote está mezclado. También se puede indicar en el registro manual. Se guarda en cada envío, se muestra y filtra en Liquidaciones, y se incluye en el CSV, mensajes y respaldos. Los envíos anteriores sin este dato se muestran como «Sin clasificar», sin suponer que son de Mercado Libre o de otro origen. La clasificación no cambia las tarifas vigentes de empresa y zona.
