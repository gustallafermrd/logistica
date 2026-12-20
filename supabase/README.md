# Activar Supabase en Ronda

La aplicación ya contiene la URL y la clave **publicable** del proyecto. No necesita la contraseña de PostgreSQL ni una clave secreta / `service_role`.

## Instalación inicial

1. En Supabase, abrí **Authentication → Users → Add user → Create new user**. Creá la cuenta de la operadora con su correo y una contraseña elegida por ella. Activá **Auto Confirm User**. No compartas esa contraseña en el repositorio ni en el chat.
2. En **SQL Editor**, ejecutá `setup.sql`. Después ejecutá `authorize-user.sql`, reemplazando `OPERADOR_EMAIL` por ese mismo correo. En la computadora del proyecto también se prepara `private-data/supabase-instalacion.sql`, que reúne ambos pasos y ya incluye el correo indicado; ese archivo privado no se publica.
3. En **Authentication → Sign In / Providers → Email**, desactivá **Allow new users to sign up** (puede estar en User Signups según la versión del panel). Dejá activo el acceso por correo y contraseña. Solo la cuenta autorizada por SQL puede usar Ronda, aunque existan otras cuentas.
4. Abrí Ronda e iniciá sesión. Si la base está vacía, se mostrará una revisión con las cantidades de datos locales y opciones para importar ese navegador, elegir un respaldo JSON o empezar vacío. Descargá el respaldo antes de importar.

Los datos locales pertenecen al navegador **y al dominio**: para recuperar datos cargados en la versión de Vercel, abrí esa misma dirección. `localhost` y Vercel tienen almacenes diferentes. También podés trasladarlos con un respaldo JSON. La demo nunca se importa.

## Qué se guarda

Tablas separadas para zonas, localidades, empresas, tarifas, envíos, liquidaciones, sus detalles y pagos. Cada envío conserva su fecha, origen (Mercado Libre u otro), cantidad y tarifa histórica. No se eliminan registros automáticamente al cumplir un mes. El texto OCR se conserva en el envío; las fotos originales se procesan en el navegador y **no se guardan** en Supabase Storage.

Las escrituras pasan por una operación transaccional que valida todo el estado de una operadora. Es apropiado para el volumen inicial de una sola persona; no utiliza suscripciones Realtime ni un servidor Node en Vercel. Para volúmenes mayores convendrá pasar a operaciones incrementales y paginación.

Los recibos activos reservan sus envíos desde que se generan. Una restricción única evita cobros duplicados. Los recibos y pagos históricos no se borran al restaurar un respaldo. Solo se permiten las transiciones pendiente → enviado / pagado / anulado y enviado → pagado / anulado. El historial pagado no se puede reabrir.

Todas las tablas expuestas tienen RLS y lectura limitada a su espacio autorizado. No hay escritura directa desde el navegador. Las funciones privilegiadas residen en el esquema `private`; **no agregues `private` a los esquemas expuestos de Data API**. Los RPC públicos comprueban la autorización antes de acceder a los datos.

Una revisión impide que una pestaña antigua sobrescriba datos nuevos. Ante un error de red o una revisión desactualizada se bloquean las escrituras hasta pulsar **Actualizar datos**; el sistema no presenta un guardado local como si fuera remoto. La copia local anterior a la migración se conserva. Los controles generales de respaldo se retiraron de la barra lateral. La copia local anterior a la migración se mantiene y la importación inicial conserva su descarga de respaldo.

## Verificación

- Entrar con la cuenta autorizada, importar, registrar un envío y recargar: debe seguir visible.
- Generar una liquidación, marcarla enviada y pagada; recargar y verificar el detalle en la empresa y en Cobros → Procesados.
- En una ventana sin sesión solo debe aparecer el acceso. La versión pública ya no incluye modo demo.
- `npm test` ejecuta también el SQL real en PostgreSQL embebido (PGlite), con roles `anon`/`authenticated` y una simulación de `auth.uid()`. Verifica acceso, revisiones, reversión transaccional, cobros duplicados, pagos y precios históricos. No sustituye la prueba final sobre el proyecto remoto después de instalar el SQL.

## Desarrollo y Vercel

`npm ci`, `npm run dev`. Para publicar: `npm run build`; Vercel usa `npm ci`, la salida `dist/` y ningún framework. El SDK oficial se empaqueta en `vendor/supabase.js`; no se cargan claves de administración ni archivos privados en la salida pública.

Referencias: [claves API](https://supabase.com/docs/guides/api/api-keys), [acceso por contraseña](https://supabase.com/docs/reference/javascript/auth-signinwithpassword), [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security).

## Compartir un espacio entre cuentas

Para que una colaboradora vea y gestione los mismos registros, ejecutá `shared-workspace.sql` como administrador y luego `authorize-shared-user.sql` reemplazando OWNER_EMAIL y MEMBER_EMAIL. Las dos cuentas deben existir y estar confirmadas; la propietaria ya debe estar autorizada. El archivo privado `private-data/habilitar-niki.sql` combina la actualización y autorización para la cuenta solicitada, junto con una consulta de verificación.

No basta con agregar la colaboradora como operadora independiente: eso abriría un espacio vacío. La columna privada `workspace_owner_id` asigna explícitamente su cuenta al espacio existente. Las lecturas, escrituras, revisiones y restricciones de cobros trabajan sobre ese mismo espacio, conservando las políticas RLS y el bloqueo de usuarios ajenos. Ambas cuentas tienen permisos para gestionar empresas, envíos, liquidaciones y pagos. Se rechaza la reasignación si la colaboradora ya tenía un espacio propio inicializado para evitar ocultar datos.

No es sincronización en vivo: para ver cambios hechos desde la otra cuenta, usá **Actualizar datos**. Si ambas editan una versión antigua, la segunda escritura se bloquea y pide actualizar.
