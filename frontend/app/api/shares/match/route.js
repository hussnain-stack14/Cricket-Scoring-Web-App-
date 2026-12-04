import { handleShareManagement } from '../../../../lib/server/shareManagement';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const GET = (request) => handleShareManagement(request, 'match', 'GET');
export const POST = (request) => handleShareManagement(request, 'match', 'POST');
export const DELETE = (request) => handleShareManagement(request, 'match', 'DELETE');
