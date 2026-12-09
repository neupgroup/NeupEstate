import { prisma } from '@neup/core/database/prisma';
import { requirePagePermission } from '@/services/permissions';
import { PERMISSIONS } from '@/services/permission-names';
import { NewLocationForm } from './location-form';

// Load parent choices for the new location form.
export default async function NewLocationPage() {
    await requirePagePermission(PERMISSIONS.manage.locationsManage);
    const parentLocations = await prisma.location.findMany({
        where: { status: 'active' },
        orderBy: [{ type: 'asc' }, { title: 'asc' }],
        select: { id: true, title: true, type: true },
    });
    return <NewLocationForm parentLocations={parentLocations} />;
}
