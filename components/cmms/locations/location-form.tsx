"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { Button } from "@/components/ui/button";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { LocationInput, LocationUpdateInput } from "@/lib/validations/cmms";
import { Loader2, MapPin, Phone, User, Clock } from "lucide-react";

// Extend the validation schema for the form
const locationFormSchema = z.object({
    tid: z.string().min(3, "TID must be at least 3 characters").max(10, "TID must not exceed 10 characters"),
    name: z.string().min(1, "Location name is required").max(255, "Name must not exceed 255 characters"),
    address: z.string().optional(),
    city: z.string().max(100, "City must not exceed 100 characters").optional(),
    province: z.string().max(100, "Province must not exceed 100 characters").optional(),
    postalCode: z.string().max(10, "Postal code must not exceed 10 characters").optional(),
    latitude: z.coerce.number().min(-90).max(90).optional(),
    longitude: z.coerce.number().min(-180).max(180).optional(),
    operationalHours: z.string().optional(),
    picName: z.string().max(255, "PIC name must not exceed 255 characters").optional(),
    picContact: z.string().max(50, "PIC contact must not exceed 50 characters").optional(),
    emergencyContact: z.string().max(50, "Emergency contact must not exceed 50 characters").optional(),
    status: z.enum(["active", "inactive", "under_construction", "decommissioned"]).default("active"),
    parentId: z.string().uuid().optional().nullable(),
});

type LocationFormData = z.infer<typeof locationFormSchema>;

interface LocationFormProps {
    initialData?: Partial<LocationInput | LocationUpdateInput>;
    onSubmit: (data: LocationFormData) => Promise<void>;
    onCancel: () => void;
    isLoading?: boolean;
    title?: string;
    parentLocations?: Array<{ id: string; name: string; tid: string }>;
}

export function LocationForm({
    initialData,
    onSubmit,
    onCancel,
    isLoading = false,
    title = "Add Location",
    parentLocations = [],
}: LocationFormProps) {
    const [isSubmitting, setIsSubmitting] = useState(false);

    const form = useForm<LocationFormData>({
        resolver: zodResolver(locationFormSchema),
        defaultValues: {
            tid: initialData?.tid || "",
            name: initialData?.name || "",
            address: initialData?.address || "",
            city: initialData?.city || "",
            province: initialData?.province || "",
            postalCode: initialData?.postalCode || "",
            latitude: initialData?.latitude,
            longitude: initialData?.longitude,
            operationalHours: initialData?.operationalHours || "",
            picName: initialData?.picName || "",
            picContact: initialData?.picContact || "",
            emergencyContact: initialData?.emergencyContact || "",
            status: (initialData?.status as any) || "active",
            parentId: initialData?.parentId || null,
        },
    });

    const handleSubmit = async (data: LocationFormData) => {
        setIsSubmitting(true);
        try {
            await onSubmit(data);
        } catch (error) {
            console.error("Error submitting location:", error);
        } finally {
            setIsSubmitting(false);
        }
    };

    const statusColors = {
        active: "bg-green-100 text-green-800",
        inactive: "bg-gray-100 text-gray-800",
        under_construction: "bg-yellow-100 text-yellow-800",
        decommissioned: "bg-red-100 text-red-800",
    };

    return (
        <Card className="w-full max-w-4xl mx-auto">
            <CardHeader>
                <CardTitle className="flex items-center gap-2">
                    <MapPin className="h-5 w-5" />
                    {title}
                </CardTitle>
                <CardDescription>
                    Enter location details. Fields marked with * are required.
                </CardDescription>
            </CardHeader>
            <CardContent>
                <Form {...form}>
                    <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-6">
                        {/* Basic Information */}
                        <div className="space-y-4">
                            <h3 className="text-lg font-medium">Basic Information</h3>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <FormField
                                    control={form.control}
                                    name="tid"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>Terminal ID (TID) *</FormLabel>
                                            <FormControl>
                                                <Input
                                                    placeholder="e.g., 160001"
                                                    {...field}
                                                    disabled={isLoading || isSubmitting}
                                                />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                                <FormField
                                    control={form.control}
                                    name="name"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>Location Name *</FormLabel>
                                            <FormControl>
                                                <Input
                                                    placeholder="e.g., Main Office Jakarta"
                                                    {...field}
                                                    disabled={isLoading || isSubmitting}
                                                />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                                <FormField
                                    control={form.control}
                                    name="status"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>Status</FormLabel>
                                            <Select
                                                onValueChange={field.onChange}
                                                defaultValue={field.value}
                                                disabled={isLoading || isSubmitting}
                                            >
                                                <FormControl>
                                                    <SelectTrigger>
                                                        <SelectValue placeholder="Select status" />
                                                    </SelectTrigger>
                                                </FormControl>
                                                <SelectContent>
                                                    <SelectItem value="active">
                                                        <div className="flex items-center gap-2">
                                                            <Badge className={statusColors.active}>Active</Badge>
                                                        </div>
                                                    </SelectItem>
                                                    <SelectItem value="inactive">
                                                        <div className="flex items-center gap-2">
                                                            <Badge className={statusColors.inactive}>Inactive</Badge>
                                                        </div>
                                                    </SelectItem>
                                                    <SelectItem value="under_construction">
                                                        <div className="flex items-center gap-2">
                                                            <Badge className={statusColors.under_construction}>
                                                                Under Construction
                                                            </Badge>
                                                        </div>
                                                    </SelectItem>
                                                    <SelectItem value="decommissioned">
                                                        <div className="flex items-center gap-2">
                                                            <Badge className={statusColors.decommissioned}>
                                                                Decommissioned
                                                            </Badge>
                                                        </div>
                                                    </SelectItem>
                                                </SelectContent>
                                            </Select>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                                <FormField
                                    control={form.control}
                                    name="parentId"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>Parent Location</FormLabel>
                                            <Select
                                                onValueChange={(value) => field.onChange(value === "null" ? null : value)}
                                                value={field.value || ""}
                                                disabled={isLoading || isSubmitting}
                                            >
                                                <FormControl>
                                                    <SelectTrigger>
                                                        <SelectValue placeholder="Select parent location (optional)" />
                                                    </SelectTrigger>
                                                </FormControl>
                                                <SelectContent>
                                                    <SelectItem value="">No Parent (Root Location)</SelectItem>
                                                    {parentLocations.map((location) => (
                                                        <SelectItem key={location.id} value={location.id}>
                                                            {location.tid} - {location.name}
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                            </div>
                            <FormField
                                control={form.control}
                                name="address"
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel>Address</FormLabel>
                                        <FormControl>
                                            <Textarea
                                                placeholder="Enter full address"
                                                {...field}
                                                disabled={isLoading || isSubmitting}
                                                rows={2}
                                            />
                                        </FormControl>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                <FormField
                                    control={form.control}
                                    name="city"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>City</FormLabel>
                                            <FormControl>
                                                <Input
                                                    placeholder="e.g., Jakarta"
                                                    {...field}
                                                    disabled={isLoading || isSubmitting}
                                                />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                                <FormField
                                    control={form.control}
                                    name="province"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>Province</FormLabel>
                                            <FormControl>
                                                <Input
                                                    placeholder="e.g., DKI Jakarta"
                                                    {...field}
                                                    disabled={isLoading || isSubmitting}
                                                />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                                <FormField
                                    control={form.control}
                                    name="postalCode"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>Postal Code</FormLabel>
                                            <FormControl>
                                                <Input
                                                    placeholder="e.g., 12345"
                                                    {...field}
                                                    disabled={isLoading || isSubmitting}
                                                />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                            </div>
                        </div>

                        <Separator />

                        {/* GPS Coordinates */}
                        <div className="space-y-4">
                            <h3 className="text-lg font-medium">GPS Coordinates</h3>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <FormField
                                    control={form.control}
                                    name="latitude"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>Latitude</FormLabel>
                                            <FormControl>
                                                <Input
                                                    type="number"
                                                    step="any"
                                                    placeholder="e.g., -6.2088"
                                                    {...field}
                                                    disabled={isLoading || isSubmitting}
                                                />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                                <FormField
                                    control={form.control}
                                    name="longitude"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>Longitude</FormLabel>
                                            <FormControl>
                                                <Input
                                                    type="number"
                                                    step="any"
                                                    placeholder="e.g., 106.8456"
                                                    {...field}
                                                    disabled={isLoading || isSubmitting}
                                                />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                            </div>
                        </div>

                        <Separator />

                        {/* Contact Information */}
                        <div className="space-y-4">
                            <h3 className="text-lg font-medium flex items-center gap-2">
                                <User className="h-5 w-5" />
                                Contact Information
                            </h3>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <FormField
                                    control={form.control}
                                    name="picName"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>PIC Name</FormLabel>
                                            <FormControl>
                                                <Input
                                                    placeholder="Person in Charge name"
                                                    {...field}
                                                    disabled={isLoading || isSubmitting}
                                                />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                                <FormField
                                    control={form.control}
                                    name="picContact"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>PIC Contact</FormLabel>
                                            <FormControl>
                                                <Input
                                                    placeholder="Phone number or email"
                                                    {...field}
                                                    disabled={isLoading || isSubmitting}
                                                />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                            </div>
                            <FormField
                                control={form.control}
                                name="emergencyContact"
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel>Emergency Contact</FormLabel>
                                        <FormControl>
                                            <Input
                                                placeholder="Emergency contact information"
                                                {...field}
                                                disabled={isLoading || isSubmitting}
                                            />
                                        </FormControl>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />
                        </div>

                        <Separator />

                        {/* Operational Information */}
                        <div className="space-y-4">
                            <h3 className="text-lg font-medium flex items-center gap-2">
                                <Clock className="h-5 w-5" />
                                Operational Information
                            </h3>
                            <FormField
                                control={form.control}
                                name="operationalHours"
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel>Operational Hours</FormLabel>
                                        <FormControl>
                                            <Textarea
                                                placeholder="e.g., Monday - Friday: 08:00 - 17:00, Saturday: 08:00 - 12:00"
                                                {...field}
                                                disabled={isLoading || isSubmitting}
                                                rows={2}
                                            />
                                        </FormControl>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />
                        </div>

                        {/* Form Actions */}
                        <div className="flex justify-end gap-4 pt-4">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={onCancel}
                                disabled={isSubmitting}
                            >
                                Cancel
                            </Button>
                            <Button
                                type="submit"
                                disabled={isSubmitting}
                            >
                                {isSubmitting ? (
                                    <>
                                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                        Saving...
                                    </>
                                ) : (
                                    "Save Location"
                                )}
                            </Button>
                        </div>
                    </form>
                </Form>
            </CardContent>
        </Card>
    );
}