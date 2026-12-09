import { notFound } from 'next/navigation';
import { prisma } from '@neup/core/database/prisma';
import { requirePagePermission } from '@/services/permissions';
import { PERMISSIONS } from '@/services/permission-names';
import { LocationEditor } from './location-editor';

// Load a location and parent choices for its detail editor.
export default async function ManageLocationDetailPage({ params }: { params: Promise<{ id: string }> }) {
    await requirePagePermission(PERMISSIONS.manage.locationsManage);
    const { id } = await params;
    const [location, parentLocations] = await Promise.all([
        prisma.location.findUnique({
            where: { id },
            select: { id: true, title: true, slug: true, type: true, childOf: true, postalCode: true, status: true },
        }),
        prisma.location.findMany({
            where: { status: 'active' },
            orderBy: [{ type: 'asc' }, { title: 'asc' }],
            select: { id: true, title: true, type: true },
        }),
    ]);
    if (!location) notFound();
    return <LocationEditor location={location} parentLocations={parentLocations} />;
}
