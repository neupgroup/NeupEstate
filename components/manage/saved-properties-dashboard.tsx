

"use client";

import { useState, useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@neup/components/ui/card';
import { Input } from '@neup/components/ui/input';
import { Button } from '@neup/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@neup/components/ui/table";
import { Alert, AlertDescription, AlertTitle } from '@neup/components/ui/alert';
import { Loader2, Search, Bookmark, AlertCircle, UserRound } from 'lucide-react';
import { Listing, User as UserType } from '@/types';
import { getSavedListingsForUser, getUsersBySavedListing } from '@/services/listings/single/engage/view';
import { Link } from '@neup/components/ui/link';
import { RelativeTime } from './relative-time';
import { type SavedListingEntry } from '@/services/listings';
import { CardGroup, CardGroupItem } from '@/components/ui/card-group';

const SearchResultDisplay = ({ title, children }: { title: string, children: React.ReactNode }) => (
    <Card className="management-card mt-6">
        <CardHeader>
            <CardTitle>{title}</CardTitle>
        </CardHeader>
        <CardContent>
            {children}
        </CardContent>
    </Card>
);

export function SavedListingsDashboard({ initialSavedListings }: { initialSavedListings: SavedListingEntry[] }) {
    const [isSearchingUser, startUserSearchTransition] = useTransition();
    const [isSearchingListing, startListingSearchTransition] = useTransition();

    const [userListingsResult, setUserListingsResult] = useState<Listing[] | null>(null);
    const [propertyUsersResult, setListingUsersResult] = useState<UserType[] | null>(null);

    const searchForm = useForm<{ query: string }>({ defaultValues: { query: '' } });
    const [searchMode, setSearchMode] = useState<'by' | 'for' | null>(null);
    const [searchValue, setSearchValue] = useState('');
    const [searchError, setSearchError] = useState('');

    const handleSavedActivitySearch = ({ query }: { query: string }) => {
        const match = query.trim().match(/^(by|for):\s*(\S+)$/i);
        setUserListingsResult(null);
        setListingUsersResult(null);
        setSearchError('');

        if (!match) {
            setSearchMode(null);
            setSearchValue('');
            setSearchError('Use by:<userId> to find their saved properties, or for:<propertyId> to find everyone who saved a property.');
            return;
        }

        const [, mode, value] = match;
        setSearchMode(mode.toLowerCase() as 'by' | 'for');
        setSearchValue(value);
        if (mode.toLowerCase() === 'by') {
            startUserSearchTransition(async () => setUserListingsResult(await getSavedListingsForUser(value)));
        } else {
            startListingSearchTransition(async () => setListingUsersResult(await getUsersBySavedListing(value)));
        }
    };

    return (
        <div className="space-y-6 max-w-6xl mx-auto">
            <header className="flex flex-col items-start gap-3">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                    <Bookmark aria-hidden="true" className="h-6 w-6" />
                </span>
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight">Saved Listings Management</h1>
                    <p className="mt-1 text-sm text-muted-foreground">
                        View recent activity and query saved property data across users.
                    </p>
                </div>
            </header>
            <section className="space-y-2">
                <form onSubmit={searchForm.handleSubmit(handleSavedActivitySearch)}>
                    <div className="relative">
                        <Button
                            htmlType="submit"
                            disabled={isSearchingUser || isSearchingListing}
                            aria-label="Search"
                            type="ghost"
                            size="icon"
                            className="absolute left-1 top-1/2 h-8 w-8 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                        >
                            {isSearchingUser || isSearchingListing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                        </Button>
                        <Input
                            id="savedActivityQuery"
                            aria-label="Search saved activity"
                            placeholder="by:userId or for:propertyId"
                            className="pl-10"
                            {...searchForm.register('query')}
                        />
                    </div>
                </form>
                {searchError && <p role="alert" className="text-sm text-destructive">{searchError}</p>}
            </section>

            {userListingsResult && (
                <SearchResultDisplay title={`Properties saved by ${searchMode === 'by' ? searchValue : 'user'}`}>
                    {userListingsResult.length > 0 ? (
                        <Table>
                            <TableHeader><TableRow><TableHead>Listing</TableHead><TableHead>Location</TableHead></TableRow></TableHeader>
                            <TableBody>
                                {userListingsResult.map(prop => (
                                    <TableRow key={prop.id}>
                                        <TableCell><Link href={`/manage/listings/${prop.id}/edit`} className="hover:underline">{prop.title}</Link></TableCell>
                                        <TableCell>{prop.location}</TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    ) : (
                        <Alert><AlertCircle className="h-4 w-4" /><AlertTitle>No Results</AlertTitle><AlertDescription>This user has not saved any listings.</AlertDescription></Alert>
                    )}
                </SearchResultDisplay>
            )}

            {propertyUsersResult && (
                 <SearchResultDisplay title={`Saves for property ${searchValue}`}>
                    {propertyUsersResult.length > 0 ? (
                         <Table>
                            <TableHeader><TableRow><TableHead>User</TableHead><TableHead>Email</TableHead></TableRow></TableHeader>
                            <TableBody>
                                {propertyUsersResult.map(user => (
                                    <TableRow key={user.id}>
                                        <TableCell>{user.name} ({user.id})</TableCell>
                                        <TableCell>{Array.isArray(user.email) ? user.email[0]?.value : user.email}</TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    ) : (
                        <Alert><AlertCircle className="h-4 w-4" /><AlertTitle>No Results</AlertTitle><AlertDescription>No users have saved this property.</AlertDescription></Alert>
                    )}
                </SearchResultDisplay>
            )}

            <section>
                    {initialSavedListings.length > 0 ? (
                        <CardGroup>
                            {initialSavedListings.map((item) => (
                                <CardGroupItem key={`${item.userId}-${item.propertyId}`} className="flex items-center gap-3 p-0">
                                    <Link
                                        href={`/manage/listings/${item.propertyId}/edit`}
                                        className="group min-w-0 flex-1 rounded-[inherit] px-4 py-3 outline-none transition-colors hover:bg-muted/30 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5"
                                    >
                                        <div className="flex min-w-0 items-start gap-3">
                                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-primary/15 bg-primary/10 text-sm font-semibold text-primary transition-colors group-hover:border-primary/35 group-hover:bg-primary/15">
                                                {item.userName?.trim().charAt(0).toUpperCase() || <UserRound className="h-5 w-5" />}
                                            </span>
                                            <span className="min-w-0 flex-1 space-y-1">
                                                <span className="line-clamp-2 block text-sm leading-snug">
                                                    <span className="font-medium">{item.userName || 'A user'}</span>
                                                    <span className="text-muted-foreground">{' saved '}</span>
                                                    <span>{item.propertyTitle}</span>
                                                </span>
                                                <span className="block truncate text-sm leading-snug text-muted-foreground">
                                                    <span>on </span>
                                                    <span>{item.propertyTitle}</span>
                                                    <span>, </span>
                                                    <RelativeTime timestamp={item.savedAt} />
                                                </span>
                                            </span>
                                        </div>
                                    </Link>
                                </CardGroupItem>
                            ))}
                        </CardGroup>
                    ) : (
                        <Alert>
                            <AlertCircle className="h-4 w-4" />
                            <AlertTitle>No Activity</AlertTitle>
                            <AlertDescription>
                                No listings have been saved by any users yet.
                            </AlertDescription>
                        </Alert>
                    )}
            </section>
        </div>
    );
}
