import { handleShareManagement } from '../../../../lib/server/shareManagement';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const GET = (request) => handleShareManagement(request, 'team', 'GET');
export const POST = (request) => handleShareManagement(request, 'team', 'POST');
export const DELETE = (request) => handleShareManagement(request, 'team', 'DELETE');
