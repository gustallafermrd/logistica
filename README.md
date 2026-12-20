# Logistica · cobros logísticos

Aplicación estática para liquidar envíos con una tarifa fija por empresa y zona. Acceso privado para cuentas autorizadas y persistencia en Supabase, sin servicios de IA pagos. Importes en ARS.

## Ejecutar y comprobar

Requiere Node.js 22 y las dependencias indicadas en el archivo de bloqueo.

```sh
npm ci
npm run dev
npm test
npm run build
```

Servidor local: http://localhost:3000. El build genera `dist/` con los módulos públicos y el SDK de Supabase empaquetado. `vercel.json` configura Framework Preset Other, instalación `npm ci`, build `npm run build` y salida `dist/`, sin funciones Node.js. `server.mjs` es exclusivamente para desarrollo local.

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
2. Seleccionar imágenes y PDF juntos en un mismo lote, hasta 100 etiquetas en total. Cada imagen o página de PDF equivale a una etiqueta; las fotos JPG/PNG/WEBP admiten hasta 15 MB por archivo.
3. El lector busca la región de papel, normaliza el contraste y prueba las cuatro orientaciones. Compara distintos modos de lectura, la foto completa y una versión de contraste adaptativo; si la lectura es débil prueba también inclinaciones de ±12°. Combina los campos complementarios de lecturas con la misma orientación.
4. La revisión muestra empresa, destinatario, dirección, referencia, zona, comuna y tarifa. El texto OCR y la foto quedan dentro de detalles opcionales, no como información principal.
5. Se prioriza la sección Dirección de entrega o Localidad, separándola de la cobertura comercial como «envío CABA y GBA». CABA y Capital Federal identifican la zona aunque no se lea un barrio. Las localidades repetidas o los resultados contradictorios requieren selección manual. Una coincidencia con una errata de un carácter se presenta como sugerencia para revisar.
6. La marca se identifica por nombre, nombres alternativos configurables en la empresa o dominio propio impreso. Si no está impresa, se usa la empresa elegida explícitamente para el lote. Si se lee una marca desconocida o contradictoria no se le asigna automáticamente la tarifa de otra empresa.
7. El usuario verifica los campos antes de confirmar. El total usa la tarifa fija de la empresa y zona seleccionadas; el valor «Cobrar» y las cantidades de productos impresas no cambian la tarifa. Un tarifario detectado como tal no se procesa como envío y puede quitarse del lote.

Tesseract.js 5.1.1 se descarga desde jsDelivr al seleccionar imágenes. El motor y el idioma español requieren internet para su descarga; el reconocimiento ocurre en el navegador. El código de esta app no envía las imágenes a un servidor. Las fuentes tipográficas se descargan de Google Fonts, con fuentes locales de respaldo.

El OCR no garantiza la lectura de texto borroso, reflejos u oculto. Las direcciones y zonas se revisan manualmente antes de liquidar. No usa geocodificación externa ni adivina una empresa sin marca o precio en el catálogo. Las fotos y datos reales usados para probar se mantienen fuera de Git y del build.

## Cuentas por empresa, liquidaciones y pagos

- En **Empresas**, la vista de cobros separa lo que está por liquidar, lo pendiente de pago y lo pagado. «Ver empresa» abre su detalle: selector de fechas, desglose por zona y origen, envíos del período e historial completo de liquidaciones. La pestaña «Tarifas y contactos» conserva la edición del catálogo.
- Cada empresa puede configurar cobro semanal, cada 15 días o mensual. Los accesos rápidos seleccionan los últimos 7 o 15 días, ambos extremos incluidos, o el mes actual hasta hoy. Las fechas siempre se pueden ajustar manualmente.
- **Generar una liquidación** captura una instantánea con los envíos no asignados de esa empresa, período y origen. Reserva esos envíos inmediatamente, por lo que no vuelven a incluirse aunque otro período se superponga. Los envíos ingresados más tarde con fechas de un período ya liquidado pueden generar un cobro adicional sin duplicar los anteriores.
- El detalle agrupa cantidad de paquetes y subtotal por zona, distingue Mercado Libre y los demás orígenes y conserva las tarifas efectivamente aplicadas. Registros antiguos por peso/distancia cuentan como un paquete por registro, sin confundir kilos con paquetes.
- Los estados son **Pendiente → Enviado → Pagado**. Abrir WhatsApp o copiar el mensaje no cambia el estado: el usuario marca que ya envió el recibo y, cuando recibe el dinero, registra el pago total con fecha y referencia opcional. También se permite registrar directamente un pago completo sin envío previo.
- Los cobros pagados desaparecen de Mensajes y permanecen en Procesados e historial. No se pueden eliminar sus envíos. Cambiar los precios o el nombre de una empresa no altera la instantánea del recibo.
- Una liquidación pendiente o enviada se puede **anular con motivo**, conservando el historial y liberando los envíos. No se anulan cobros pagados en esta versión. No hay pagos parciales.
- El detalle ofrece el botón «Exportar desglose Excel», que descarga un .xlsx con las mismas seis columnas, fechas y tipos de paquete agrupados, importes numéricos y totales por día y período; el nombre de la empresa y las fechas figuran en el encabezado. También ofrece el CSV de envíos y una imagen PNG del comprobante con período, paquetes, desglose por zona y total. La preparación y el detalle del cobro incluyen un desglose diario: bloques por fecha, empresa y tipo de paquete (Particular, Mercado Libre o Sin clasificar), con una fila por zona y tarifa aplicada, cantidad de paquetes y subtotal. Las tarifas históricas distintas se muestran por separado. Se incluyen totales por día y del período. La tabla usa celdas agrupadas para la fecha y el tipo de paquete, con fondo blanco y bordes neutros; la empresa figura en el encabezado del cobro, sin repetir una columna en el desglose. Se muestra también en la imagen PNG y en el mensaje de WhatsApp. Se mantiene una única liquidación por período; el desglose se calcula con los envíos y las tarifas históricas del comprobante. WhatsApp incluye el período, cantidades e importes por zona, detalle diario con cantidades y tarifas (sin repetir subtotales por fila), paquetes totales y total a abonar. Usa emojis y negritas de WhatsApp para los encabezados y el total. Requiere un número de empresa válido para abrir el enlace directo `api.whatsapp.com/send/` (evita la redirección de `wa.me` que puede dañar emojis); no envía automáticamente mensajes.
- Se validan los respaldos para impedir referencias duplicadas a un mismo envío y totales incoherentes. Una pestaña con una versión desactualizada de los datos no sobrescribe silenciosamente los cambios de otra pestaña: se solicita recargar.

## Almacenamiento y respaldo

Empresas, tarifas, envíos, liquidaciones y pagos se guardan en Supabase después de iniciar sesión y activar el esquema. Consultá [la instalación y migración](supabase/README.md). No hay borrado automático por antigüedad. Los respaldos JSON incluyen el estado completo; la copia local previa a la migración se conserva. La web solo confirma un guardado cuando responde la base de datos.

Los respaldos anteriores sin liquidaciones de cobro siguen siendo importables. La migración conserva empresas, contactos y envíos históricos. Las antiguas tarifas por peso o distancia no se convierten en precios fijos nuevos. Se conserva una copia del estado v1 bajo `ronda-respaldo-v1`.

Vercel Hobby restringe su uso a proyectos personales no comerciales: https://vercel.com/docs/plans/hobby.

## Paquetes de Mercado Libre

La casilla «Paquetes de Mercado Libre» clasifica el lote de fotos antes de leerlo. La revisión permite corregir el origen por etiqueta si el lote está mezclado. También se puede indicar en el registro manual. Se guarda en cada envío, se muestra y filtra en Envíos, y se incluye en el CSV, mensajes y respaldos. Los envíos anteriores sin este dato se muestran como «Sin clasificar», sin suponer que son de Mercado Libre o de otro origen. La clasificación no cambia las tarifas vigentes de empresa y zona.

## Listado de envíos y comprobante visual

En Envíos se muestran 100 registros por página, ordenados por fecha descendente; a igual fecha, primero el último cargado. Los filtros reinician la página y los indicadores y el CSV consideran todos los resultados filtrados. El detalle de cobro permite descargar una imagen PNG del encabezado y la tabla por zonas hasta el total, sin controles ni mensajes. La imagen se genera en el navegador a un ancho fijo y al doble de resolución para conservar sus columnas también desde pantallas pequeñas. Registrar pago recibido se destaca en verde; las acciones del mensaje se alinean a la derecha.

En la revisión de etiquetas, la fecha de cada envío aparece junto al destinatario y el botón para determinar la zona está junto a comuna/localidad. Las fechas editadas se conservan al quitar otra etiqueta del lote. Para compartir un espacio entre cuentas, ver [autorización compartida](supabase/README.md#compartir-un-espacio-entre-cuentas).

La barra lateral muestra únicamente la navegación: se retiraron los controles de respaldo y el estado de guardado. La numeración de liquidaciones se conserva internamente y se omite de la interfaz, los mensajes y las exportaciones visibles; las empresas y períodos identifican los comprobantes. El nombre de la empresa encabeza tanto el detalle de cobro como su imagen descargada. Los botones de WhatsApp y registro de pago comparten el mismo estilo verde.

## WhatsApp, descarga automática y portapapeles

En Cobros y Mensajes, **Enviar por Whatsapp** es un enlace HTML directo al chat de la empresa, con el mensaje actual y apertura en otra pestaña. La apertura no depende de `window.open`, una pestaña vacía ni de que termine el render de la imagen. Editar el mensaje actualiza el enlace, incluso antes de pulsarlo.

Durante el mismo click se inicia la copia de **la imagen PNG** al portapapeles y se genera y descarga el comprobante en paralelo. Si la copia se confirma, se puede pegar con ⌘V o Ctrl+V. El texto preparado no reemplaza la imagen del portapapeles. Si la copia no está disponible o es rechazada, se conserva la descarga. Debajo del mensaje aparece el resultado y otro enlace directo **Abrir WhatsApp**.

Si falta el teléfono o es inválido, se solicita únicamente ese dato. Después de guardarlo, se pulsa **Enviar por Whatsapp** para abrir el enlace con un click nuevo, sin depender de permisos de ventanas emergentes tras una petición de red. No se utiliza un selector de compartir, ni se sube la imagen a Supabase ni se envía automáticamente un mensaje por la API de WhatsApp Business. Abrir WhatsApp no marca el cobro como enviado o pagado.

La marca visible es **Logistica**, con **Buenos Aires** debajo. El panel lateral usa SVG locales de [Lucide](https://lucide.dev/icons/): paquete, edificios, recibo, mapa con ubicación y burbuja de mensajes. Su licencia se conserva en `icons-LICENSE.txt`.

## Nuevas cargas de envíos

La sección de carga ofrece **Subir imágenes o PDF**, **Carga masiva Excel** y **Envío individual**. La plantilla Excel se descarga desde su modal; admite `.xlsx` y `.xls`, una hoja, hasta 5.000 filas y 10 MB. Incluye empresa, fecha, zona/localidad, destinatario, dirección, referencia, cantidad y origen Mercado Libre. Se calculan las tarifas del catálogo y se revisa todo antes de guardar. Los errores bloquean la importación completa.

Los PDF admiten una etiqueta por página, hasta 20 MB por archivo y 100 etiquetas en total por lote (contando también imágenes). Se leen sus textos y se representan las páginas con PDF.js; para páginas escaneadas se utiliza el mismo OCR que con las fotos. PDF con contraseña, dañados o con demasiadas páginas no se importan. Siempre se revisan empresa, dirección, zona y tarifa antes de confirmar. Los lectores Excel/PDF se incluyen en los archivos estáticos; no hay procesamiento de documentos en el servidor.

Los nombres se comparan sin distinguir mayúsculas/minúsculas y normalizando Unicode, tanto dentro de un lote como frente a archivos ya confirmados. Se registran solo después del guardado exitoso; se mantienen en Supabase y respaldos, incluso si se elimina un envío. En PDF con páginas quitadas, guardar las restantes registra el nombre del PDF completo. El control es por nombre: renombrar un mismo contenido evita esa coincidencia; las cargas históricas que no conservaron su nombre no pueden detectarse retroactivamente. Las fotos/PDF originales no se almacenan en Supabase.

**Quitar etiqueta del lote** aparece en rojo y requiere confirmación; cancelar conserva la foto y aceptar preserva las correcciones del resto del lote. El footer enlaza **simplificIA** a https://simplificia.com.ar.

La aplicación de producción requiere iniciar sesión y no ofrece modo demo. Los datos ficticios se conservan únicamente como fixtures de pruebas, excluidos del build público.

El modal de nueva liquidación ofrece un selector de empresas ordenado alfabéticamente, sin un campo de búsqueda adicional. Todos los modales usan una altura uniforme de 44 px para selects y campos de una línea; el botón «Generar liquidación» solo se habilita tras elegir una empresa con envíos disponibles.

Empresas y Cobros incluyen buscadores por nombre que filtran al escribir, sin distinguir tildes ni mayúsculas. Se combinan con los filtros de estado y empresa existentes; en Empresas también están disponibles en Tarifas y contactos. Cobros encuentra tanto el nombre histórico del comprobante como el nombre actual de la empresa.
