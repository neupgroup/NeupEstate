"use client";

import type { Control } from "react-hook-form";
import type { CreateListingFormValues } from "@/types";
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@neup/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

// Render the optional income details collected for a listing.
export function EarningsSection({ control }: { control: Control<CreateListingFormValues> }) {
    return (
        <section className="space-y-6 rounded-xl border border-border bg-card p-5 text-card-foreground">
            <div className="space-y-1">
                <h2 className="text-lg font-semibold">Earnings</h2>
                <p className="text-sm text-muted-foreground">Add estimated rental or other income for this property.</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
                <FormField control={control} name="earnings.type" render={({ field }) => (
                    <FormItem>
                        <FormLabel>Income type</FormLabel>
                        <Select value={field.value ?? "rental"} onValueChange={field.onChange}>
                            <FormControl><SelectTrigger><SelectValue placeholder="Select income type" /></SelectTrigger></FormControl>
                            <SelectContent>
                                <SelectItem value="rental">Rental</SelectItem>
                                <SelectItem value="income">Other income</SelectItem>
                            </SelectContent>
                        </Select>
                        <FormMessage />
                    </FormItem>
                )} />
                <FormField control={control} name="earnings.currency" render={({ field }) => (
                    <FormItem>
                        <FormLabel>Currency</FormLabel>
                        <Select value={field.value ?? "USD"} onValueChange={field.onChange}>
                            <FormControl><SelectTrigger><SelectValue placeholder="Select currency" /></SelectTrigger></FormControl>
                            <SelectContent>
                                <SelectItem value="NPR">NPR</SelectItem>
                                <SelectItem value="USD">USD</SelectItem>
                                <SelectItem value="INR">INR</SelectItem>
                            </SelectContent>
                        </Select>
                        <FormMessage />
                    </FormItem>
                )} />
                <FormField control={control} name="earnings.monthly" render={({ field }) => (
                    <FormItem>
                        <FormLabel>Monthly earnings</FormLabel>
                        <FormControl><Input type="number" min="0" step="any" value={field.value ?? ""} onChange={(event) => field.onChange(event.target.value === "" ? undefined : Number(event.target.value))} /></FormControl>
                        <FormMessage />
                    </FormItem>
                )} />
                <FormField control={control} name="earnings.yearly" render={({ field }) => (
                    <FormItem>
                        <FormLabel>Yearly earnings</FormLabel>
                        <FormControl><Input type="number" min="0" step="any" value={field.value ?? ""} onChange={(event) => field.onChange(event.target.value === "" ? undefined : Number(event.target.value))} /></FormControl>
                        <FormMessage />
                    </FormItem>
                )} />
            </div>
        </section>
    );
}

// Keep the earnings step's loading state in the same file as its form.
export function EarningsSectionSkeleton() {
    return (
        <section aria-label="Loading earnings section" className="space-y-6 rounded-xl border border-border bg-card p-5">
            <div className="h-6 w-36 animate-pulse rounded bg-muted" />
            <div className="grid gap-4 sm:grid-cols-2">
                {Array.from({ length: 4 }, (_, index) => <div key={index} className="h-10 animate-pulse rounded-md bg-muted" />)}
            </div>
        </section>
    );
}
