import { issueSignedToken } from '@vercel/blob';
import { handleUploadPresigned } from '@vercel/blob/client';
import { isAuthorized, json } from '../lib/catalog.js';

const LIMITS = {
  allowedContentTypes: ['model/gltf-binary', 'model/vnd.usdz+zip', 'application/octet-stream'],
  maximumSizeInBytes: 100 * 1024 * 1024,
};

// Da al navegador una URL presignada para subir el .glb o .usdz directamente a Blob,
// sin pasar por el límite de tamaño de las funciones. Funciona con credenciales OIDC
// (BLOB_STORE_ID + token temporal de Vercel), sin token fijo de lectura/escritura.
export async function POST(request) {
  const body = await request.json();
  try {
    const result = await handleUploadPresigned({
      body,
      request,
      getSignedToken: async (pathname, clientPayload) => {
        if (!isAuthorized(clientPayload)) throw new Error('Contraseña incorrecta');
        if (!/\.(glb|usdz)$/i.test(pathname)) throw new Error('Solo se admiten archivos .glb o .usdz');
        const token = await issueSignedToken({
          pathname,
          operations: ['put'],
          validUntil: Date.now() + 15 * 60 * 1000,
          ...LIMITS,
        });
        return { token, urlOptions: LIMITS };
      },
    });
    return json(result);
  } catch (err) {
    return json({ error: err.message }, 400);
  }
}
