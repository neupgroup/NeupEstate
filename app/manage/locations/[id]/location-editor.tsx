'use client';

import { useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ImagePlus, Trash2, Upload } from 'lucide-react';
import { Button } from '@neup/components/ui/button';
import { Input } from '@neup/components/ui/input';
import { CardGroup, CardGroupItem } from '@/components/ui/card-group';
import { updateLocationAction, updateLocationImagesAction } from '../actions';
import { uploadListingMediaFile } from '@/components/manage/property-form-sections/media-upload';

type LocationRecord = {
    id: string;
    title: string;
    slug: string | null;
    type: string;
    childOf: string | null;
    postalCode: string | null;
    status: string;
    images: unknown;
};
type ParentLocation = { id: string; title: string; type: string };

const locationTypes = [
    'country', 'province', 'area', 'municipality', 'ruralMunicipality',
    'subMetropolitanCity', 'metropolitanCity', 'locality',
];

// Edit a location and preserve its hierarchy through the existing server action.
export function LocationEditor({ location, parentLocations, parentLocationsChain }: {
    location: LocationRecord;
    parentLocations: ParentLocation[];
    parentLocationsChain: ParentLocation[];
}) {
    const router = useRouter();
    const [isPending, startTransition] = useTransition();
    const [message, setMessage] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [images, setImages] = useState(() => Array.isArray(location.images) ? location.images.filter(isLocationImage) : []);
    const [isUploading, setIsUploading] = useState(false);
    const [isDraggingImages, setIsDraggingImages] = useState(false);
    const fileInputRef = useRef<HTMLInputElement | null>(null);

    function isLocationImage(image: unknown): image is string {
        return typeof image === 'string' && image.trim().length > 0;
    }

    async function uploadLocationImages(files: FileList | null) {
        const selectedFiles = Array.from(files ?? []);
        if (selectedFiles.length === 0) return;
        setIsUploading(true);
        setError(null);
        try {
            const uploadedImages: string[] = [];
            for (const file of selectedFiles) {
                uploadedImages.push(await uploadListingMediaFile({ file, platform: 'location', contentIds: ['images'] }));
            }
            const nextImages = [...images, ...uploadedImages];
            const formData = new FormData();
            formData.set('images', JSON.stringify(nextImages));
            await updateLocationImagesAction(location.id, formData);
            setImages(nextImages);
            setMessage('Location images saved.');
            router.refresh();
        } catch (uploadError) {
            setError(uploadError instanceof Error ? uploadError.message : 'Unable to upload location images.');
        } finally {
            setIsUploading(false);
        }
    }

    function handleImageDrop(event: React.DragEvent<HTMLElement>) {
        event.preventDefault();
        setIsDraggingImages(false);
        if (!isUploading) void uploadLocationImages(event.dataTransfer.files);
    }

    function removeLocationImage(imageIndex: number) {
        const nextImages = images.filter((_, index) => index !== imageIndex);
        const formData = new FormData();
        formData.set('images', JSON.stringify(nextImages));
        setError(null);
        startTransition(async () => {
            try {
                await updateLocationImagesAction(location.id, formData);
                setImages(nextImages);
                setMessage('Location image removed.');
                router.refresh();
            } catch (removeError) {
                setError(removeError instanceof Error ? removeError.message : 'Unable to remove location image.');
            }
        });
    }

    function saveLocation(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        setMessage(null);
        setError(null);
        startTransition(async () => {
            try {
                await updateLocationAction(location.id, formData);
                setMessage('Location updated.');
                router.refresh();
            } catch (saveError) {
                setError(saveError instanceof Error ? saveError.message : 'Unable to update location.');
            }
        });
    }

    return (
        <div className="space-y-6">
            <Link href="/manage/locations" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
                <ArrowLeft className="h-4 w-4" /> Locations
            </Link>
            <header>
                <h1 className="text-2xl font-semibold tracking-tight">{location.title}</h1>
                <p className="mt-1 text-sm text-muted-foreground">Edit location details and hierarchy.</p>
            </header>
            <CardGroup>
                <CardGroupItem>
                    <section aria-labelledby="parent-locations-title" className="space-y-4">
                        <div>
                            <h2 id="parent-locations-title" className="text-lg font-semibold">Parent locations</h2>
                            <p className="mt-1 text-sm text-muted-foreground">The full hierarchy from the top-level location down.</p>
                        </div>
                        {parentLocationsChain.length > 0 ? (
                            <ol className="space-y-2">
                                {parentLocationsChain.map((parent, index) => (
                                    <li key={parent.id} className="flex items-center justify-between gap-4 rounded-xl bg-background px-4 py-3">
                                        <span className="font-medium">{parent.title}</span>
                                        <span className="text-sm text-muted-foreground">{parent.type}{index === parentLocationsChain.length - 1 ? ' · Direct parent' : ''}</span>
                                    </li>
                                ))}
                            </ol>
                        ) : <p className="text-sm text-muted-foreground">This location has no parents.</p>}
                    </section>
                </CardGroupItem>
            </CardGroup>
            <CardGroup>
                <CardGroupItem>
                    <section
                        aria-labelledby="location-images-title"
                        onDragEnter={(event) => { event.preventDefault(); setIsDraggingImages(true); }}
                        onDragOver={(event) => event.preventDefault()}
                        onDragLeave={(event) => {
                            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsDraggingImages(false);
                        }}
                        onDrop={handleImageDrop}
                        className={`space-y-4 rounded-xl transition ${isDraggingImages ? 'ring-2 ring-primary ring-offset-2' : ''}`}
                    >
                        <div>
                            <h2 id="location-images-title" className="text-lg font-semibold">Location images</h2>
                            <p className="mt-1 text-sm text-muted-foreground">Upload images to represent this location.</p>
                        </div>
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
                            <button type="button" onClick={() => fileInputRef.current?.click()} disabled={isUploading} className={`flex aspect-square flex-col items-center justify-center gap-3 rounded-2xl border border-dashed p-4 text-center transition disabled:opacity-60 ${isDraggingImages ? 'border-primary bg-primary/5' : 'bg-background'}`}>
                                {isDraggingImages ? <Upload className="h-7 w-7 text-primary" /> : <ImagePlus className="h-7 w-7 text-muted-foreground" />}
                                <span className="text-sm font-medium">{isUploading ? 'Uploading…' : isDraggingImages ? 'Drop images here' : 'Add images'}</span>
                                {!isDraggingImages && !isUploading && <span className="text-xs text-muted-foreground">or drag and drop</span>}
                            </button>
                            {images.map((image, index) => (
                                <div key={`${image}-${index}`} className="relative aspect-square overflow-hidden rounded-2xl border bg-background">
                                    <img src={image} alt={`${location.title} image ${index + 1}`} className="h-full w-full object-cover" />
                                    <button type="button" onClick={() => removeLocationImage(index)} disabled={isPending || isUploading} aria-label={`Remove image ${index + 1}`} className="absolute right-2 top-2 rounded-full bg-background/90 p-2 text-foreground shadow disabled:opacity-60">
                                        <Trash2 className="h-4 w-4" />
                                    </button>
                                </div>
                            ))}
                        </div>
                        <input ref={fileInputRef} type="file" accept="image/*,.svg" multiple className="hidden" disabled={isUploading} onChange={(event) => { void uploadLocationImages(event.currentTarget.files); event.currentTarget.value = ''; }} />
                    </section>
                </CardGroupItem>
            </CardGroup>
            {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
            {error && <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}
            <CardGroup>
                <CardGroupItem>
                    <form onSubmit={saveLocation} className="grid gap-5 sm:grid-cols-2">
                        <label className="space-y-2 text-sm font-medium">
                            Location title
                            <Input name="title" defaultValue={location.title} required />
                        </label>
                        <label className="space-y-2 text-sm font-medium">
                            Slug
                            <Input name="slug" defaultValue={location.slug ?? ''} />
                        </label>
                        <label className="space-y-2 text-sm font-medium">
                            Location type
                            <select name="type" defaultValue={location.type} required className="h-10 w-full rounded-xl border border-input bg-background px-3 text-sm">
                                {locationTypes.map((type) => <option key={type} value={type}>{type}</option>)}
                            </select>
                        </label>
                        <label className="space-y-2 text-sm font-medium">
                            Parent location
                            <select name="childOf" defaultValue={location.childOf ?? ''} className="h-10 w-full rounded-xl border border-input bg-background px-3 text-sm">
                                <option value="">No parent</option>
                                {parentLocations.filter((parent) => parent.id !== location.id).map((parent) => (
                                    <option key={parent.id} value={parent.id}>{parent.title} ({parent.type})</option>
                                ))}
                            </select>
                        </label>
                        <label className="space-y-2 text-sm font-medium">
                            Postal code
                            <Input name="postalCode" defaultValue={location.postalCode ?? ''} />
                        </label>
                        <label className="space-y-2 text-sm font-medium">
                            Status
                            <select name="status" defaultValue={location.status} required className="h-10 w-full rounded-xl border border-input bg-background px-3 text-sm">
                                <option value="active">active</option>
                                <option value="inactive">inactive</option>
                            </select>
                        </label>
                        <div className="flex gap-2 sm:col-span-2">
                            <Button htmlType="submit" type="solid" disabled={isPending}>{isPending ? 'Saving…' : 'Save changes'}</Button>
                            <Button asChild type="outlined"><Link href="/manage/locations">Cancel</Link></Button>
                        </div>
                    </form>
                </CardGroupItem>
            </CardGroup>
        </div>
    );
}
