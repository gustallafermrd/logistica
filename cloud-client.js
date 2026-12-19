import {createClient} from './vendor/supabase.js';
import {supabaseUrl,supabasePublishableKey} from './public-config.js';
export const supabase=createClient(supabaseUrl,supabasePublishableKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});
export function cloudError(error){
 if(error?.code==='PGRST202'||error?.code==='42P01')return 'Falta instalar la estructura de Logistica en Supabase. Ejecutá el archivo de instalación en SQL Editor y volvé a intentar.';
 if(error?.code==='42501')return 'Esta cuenta no está autorizada. Revisá que esté confirmada y agregada como operadora con el archivo de autorización.';
 if(error?.code==='40001')return 'Los datos cambiaron en otra pestaña o equipo. Actualizá los datos antes de volver a guardar.';
 if(error?.message==='Invalid login credentials')return 'Correo o contraseña incorrectos.';
 if(error?.message==='Email not confirmed')return 'La cuenta todavía no tiene el correo confirmado.';
 return error?.message?.includes('fetch')||error?.name==='AbortError'?'No se pudo confirmar la conexión. Revisá internet y actualizá los datos antes de continuar.':error?.message||'No se pudo conectar con Supabase.';
}
async function rpc(name,params){const {data,error}=await supabase.rpc(name,params).abortSignal(AbortSignal.timeout(20000));if(error)throw error;return data;}
export const loadCloud=()=>rpc('ronda_load_state');
export const saveCloud=(state,revision,requestId)=>rpc('ronda_save_state',{p_state:state,p_expected_revision:revision,p_request_id:requestId});
