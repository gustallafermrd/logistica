# Ronda · demo de cobros logísticos

Aplicación estática, sin backend, cuentas ni servicios de IA pagos. Empresas y montos ficticios. Importes en pesos argentinos.

## Ejecutar

Requiere Node.js 18 o superior. No necesita instalar dependencias.

```sh
npm run dev
```

Abrir http://localhost:3000. Usar siempre el mismo navegador y dirección para acceder a los datos guardados. `npm test` ejecuta las pruebas de cálculos, lectura de texto, respaldos y exportación.

## Recorrido de prueba

1. Revisar los cinco envíos ficticios iniciales.
2. Crear o editar zonas con tarifa fija, por kilo o por kilómetro.
3. Crear o editar empresas y asignarles zona; el teléfono es opcional.
4. Registrar un envío o elegir «Probar con un ejemplo» en el panel de importación. Resolver la empresa desconocida antes de confirmar. Las unidades deben coincidir con la modalidad de la zona.
5. Exportar el detalle CSV compatible con Excel; respeta el filtro de la vista actual.
6. En Mensajes, copiar el detalle por empresa o abrir WhatsApp si tiene teléfono. Los mensajes incluyen todos los envíos registrados; no hay seguimiento de pagos en esta demo.
7. Descargar un respaldo JSON. Restaurarlo reemplaza los datos después de confirmar.

Cada envío guarda su zona, modalidad, tarifa y total originales. Cambiar el tarifario o la zona de una empresa no altera los envíos anteriores.

## Lectura de imágenes

Tesseract.js 5.1.1 se carga desde jsDelivr al seleccionar una imagen. El idioma español y el motor se descargan desde los servidores configurados por la biblioteca. Necesita internet para esas descargas; el reconocimiento ocurre en el navegador y el código de esta app no envía la imagen a un servidor. Fuentes tipográficas desde Google Fonts, con fuentes locales de respaldo.

Acepta JPG, PNG y WEBP de hasta 15 MB. Revisión manual obligatoria: en esta versión el formato es `Empresa; 12,5 kg`, `Empresa; 24 km` o `Empresa; 1 envio`, una fila por envío. El texto original se puede corregir antes de convertirlo en filas. La adaptación a los formatos reales, importación de listados Excel nativos, rangos de peso y cálculo de rutas quedan para cuando se reciban ejemplos.

## Datos y despliegue

Datos en localStorage, sin sincronización. Borrar los datos del navegador elimina la información; descargar respaldos regularmente. La URL/origen identifica el almacenamiento: cambiar de puerto o dominio crea otro espacio. No abrir `index.html` directamente: utilizar el servidor local o un hosting estático.

Para desplegar, ejecutar `npm run build` y publicar la carpeta `dist/` en un hosting estático compatible con uso comercial. El build copia únicamente los cinco archivos de la aplicación; no publica el servidor local ni las pruebas. `vercel.json` configura Vercel con Framework Preset Other, build `npm run build` y salida `dist`, sin funciones Node.js. Vercel Hobby restringe su uso a proyectos personales no comerciales: https://vercel.com/docs/plans/hobby. El servidor incluido es exclusivamente de desarrollo local.

## Cargas masivas CSV

En Empresas y Zonas y tarifas hay botones para subir CSV y descargar plantillas. Cada archivo admite hasta 5.000 filas y 5 MB, separadas por comas o punto y coma, incluidos campos entre comillas. Guardar CSV en UTF-8. Revisar la vista previa y confirmar para guardar: los errores bloquean toda la importación.

- Empresas: encabezados `empresa;zona;telefono`. La zona debe existir. El teléfono es opcional e incluye el código internacional. Omitir la columna conserva el teléfono existente; una celda vacía lo borra.
- Zonas: encabezados `zona;modalidad;tarifa`. Modalidades `fijo`, `kg` o `km`. Tarifas sin separadores de miles, con hasta dos decimales (por ejemplo `850,50` con punto y coma como delimitador).
- Un nombre coincidente, ignorando tildes y puntuación, actualiza el registro conservando su identificador. Los nombres repetidos en el archivo se señalan como error. Los envíos anteriores conservan sus tarifas.

Cada mensaje tiene un botón de WhatsApp. Con teléfono abre `wa.me` con el texto editado preparado para enviar y procura copiarlo al portapapeles. Sin teléfono abre la edición de empresa para completarlo. El navegador y WhatsApp deciden si abrir la aplicación instalada o la versión web; la aplicación nunca envía el mensaje automáticamente.
