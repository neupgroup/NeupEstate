import { notFound } from 'next/navigation';
import { prisma } from '@neup/core/database/prisma';
import { requirePagePermission } from '@/services/permissions';
import { PERMISSIONS } from '@/services/permission-names';
import { LocationEditor } from './location-editor';

// Load a location, its ancestor chain, and parent choices for its detail editor.
export default async function ManageLocationDetailPage({ params }: { params: Promise<{ id: string }> }) {
    await requirePagePermission(PERMISSIONS.manage.locationsManage);
    const { id } = await params;
    const [location, parentLocations] = await Promise.all([
        prisma.location.findUnique({
            where: { id },
            select: { id: true, title: true, slug: true, type: true, childOf: true, postalCode: true, status: true, images: true },
        }),
        prisma.location.findMany({
            where: { status: 'active' },
            orderBy: [{ type: 'asc' }, { title: 'asc' }],
            select: { id: true, title: true, type: true },
        }),
    ]);
    if (!location) notFound();

    const parentLocationsChain: { id: string; title: string; type: string }[] = [];
    const visitedLocationIds = new Set([location.id]);
    let parentId = location.childOf;
    while (parentId && !visitedLocationIds.has(parentId)) {
        visitedLocationIds.add(parentId);
        const parent = await prisma.location.findUnique({
            where: { id: parentId },
            select: { id: true, title: true, type: true, childOf: true },
        });
        if (!parent) break;
        parentLocationsChain.push({ id: parent.id, title: parent.title, type: parent.type });
        parentId = parent.childOf;
    }

    return <LocationEditor location={location} parentLocations={parentLocations} parentLocationsChain={parentLocationsChain.reverse()} />;
}
