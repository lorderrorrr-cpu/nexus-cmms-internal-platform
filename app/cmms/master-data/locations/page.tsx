"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Plus, MapPin, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { toast } from "sonner";

import { LocationForm } from "@/components/cmms/locations/location-form";
import { LocationTable } from "@/components/cmms/locations/location-table";
import { Location, LocationQuery, LocationInput, LocationUpdateInput } from "@/lib/validations/cmms";

interface LocationResponse {
    data: Location[];
    pagination: {
        page: number;
        limit: number;
        total: number;
        totalPages: number;
        hasNext: boolean;
        hasPrev: boolean;
    };
}

export default function LocationsPage() {
    const router = useRouter();
    const [locations, setLocations] = useState<Location[]>([]);
    const [pagination, setPagination] = useState({
        page: 1,
        limit: 20,
        total: 0,
        totalPages: 0,
        hasNext: false,
        hasPrev: false,
    });
    const [isLoading, setIsLoading] = useState(false);
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
    const [selectedLocation, setSelectedLocation] = useState<Location | null>(null);
    const [currentQuery, setCurrentQuery] = useState<LocationQuery>({
        page: 1,
        limit: 20,
        search: "",
        sortBy: "createdAt",
        sortOrder: "desc",
    });

    // Fetch locations
    const fetchLocations = async (query: LocationQuery) => {
        setIsLoading(true);
        try {
            const params = new URLSearchParams();
            Object.entries(query).forEach(([key, value]) => {
                if (value !== undefined && value !== null && value !== "") {
                    params.append(key, value.toString());
                }
            });

            const response = await fetch(`/api/cmms/locations?${params.toString()}`);

            if (!response.ok) {
                throw new Error("Failed to fetch locations");
            }

            const data: LocationResponse = await response.json();
            setLocations(data.data);
            setPagination(data.pagination);
        } catch (error) {
            console.error("Error fetching locations:", error);
            toast.error("Failed to load locations");
        } finally {
            setIsLoading(false);
        }
    };

    // Handle location creation
    const handleCreateLocation = async (data: LocationInput) => {
        try {
            const response = await fetch("/api/cmms/locations", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify(data),
            });

            if (!response.ok) {
                const error = await response.json();
                throw new Error(error.error || "Failed to create location");
            }

            toast.success("Location created successfully");
            setIsFormOpen(false);
            setSelectedLocation(null);
            await fetchLocations(currentQuery);
        } catch (error) {
            console.error("Error creating location:", error);
            toast.error(error instanceof Error ? error.message : "Failed to create location");
        }
    };

    // Handle location update
    const handleUpdateLocation = async (data: LocationUpdateInput) => {
        if (!selectedLocation) return;

        try {
            const response = await fetch(`/api/cmms/locations/${selectedLocation.id}`, {
                method: "PUT",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify(data),
            });

            if (!response.ok) {
                const error = await response.json();
                throw new Error(error.error || "Failed to update location");
            }

            toast.success("Location updated successfully");
            setIsFormOpen(false);
            setSelectedLocation(null);
            await fetchLocations(currentQuery);
        } catch (error) {
            console.error("Error updating location:", error);
            toast.error(error instanceof Error ? error.message : "Failed to update location");
        }
    };

    // Handle location deletion
    const handleDeleteLocation = async () => {
        if (!selectedLocation) return;

        try {
            const response = await fetch(`/api/cmms/locations/${selectedLocation.id}`, {
                method: "DELETE",
            });

            if (!response.ok) {
                const error = await response.json();
                throw new Error(error.error || "Failed to delete location");
            }

            toast.success("Location deleted successfully");
            setIsDeleteDialogOpen(false);
            setSelectedLocation(null);
            await fetchLocations(currentQuery);
        } catch (error) {
            console.error("Error deleting location:", error);
            toast.error(error instanceof Error ? error.message : "Failed to delete location");
        }
    };

    // Handle view location
    const handleViewLocation = (location: Location) => {
        router.push(`/cmms/master-data/locations/${location.id}`);
    };

    // Handle edit location
    const handleEditLocation = (location: Location) => {
        setSelectedLocation(location);
        setIsFormOpen(true);
    };

    // Handle delete location click
    const handleDeleteLocationClick = (location: Location) => {
        setSelectedLocation(location);
        setIsDeleteDialogOpen(true);
    };

    // Handle query change
    const handleQueryChange = (newQuery: Partial<LocationQuery>) => {
        const updatedQuery = { ...currentQuery, ...newQuery };
        setCurrentQuery(updatedQuery);
        fetchLocations(updatedQuery);
    };

    // Handle page change
    const handlePageChange = (page: number) => {
        handleQueryChange({ page });
    };

    // Handle form submit
    const handleFormSubmit = async (data: any) => {
        if (selectedLocation) {
            await handleUpdateLocation(data);
        } else {
            await handleCreateLocation(data);
        }
    };

    // Handle form cancel
    const handleFormCancel = () => {
        setIsFormOpen(false);
        setSelectedLocation(null);
    };

    // Initial load
    useEffect(() => {
        fetchLocations(currentQuery);
    }, []);

    return (
        <div className="container mx-auto py-6 space-y-6">
            {/* Header */}
            <div className="flex items-center justify-between">
                <div>
                    <div className="flex items-center gap-2 mb-2">
                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => router.back()}
                            className="text-muted-foreground"
                        >
                            <ArrowLeft className="h-4 w-4 mr-2" />
                            Back
                        </Button>
                    </div>
                    <h1 className="text-3xl font-bold tracking-tight">Locations</h1>
                    <p className="text-muted-foreground">
                        Manage your organization's locations, sites, and facilities.
                    </p>
                </div>
                <Button onClick={() => setIsFormOpen(true)} disabled={isLoading}>
                    <Plus className="mr-2 h-4 w-4" />
                    Add Location
                </Button>
            </div>

            {/* Statistics Cards */}
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium">Total Locations</CardTitle>
                        <MapPin className="h-4 w-4 text-muted-foreground" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">{pagination.total}</div>
                        <p className="text-xs text-muted-foreground">
                            Active sites and facilities
                        </p>
                    </CardContent>
                </Card>
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium">Active Locations</CardTitle>
                        <div className="h-2 w-2 rounded-full bg-green-500" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">
                            {locations.filter(l => l.status === "active").length}
                        </div>
                        <p className="text-xs text-muted-foreground">
                            Currently operational
                        </p>
                    </CardContent>
                </Card>
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium">Inactive Locations</CardTitle>
                        <div className="h-2 w-2 rounded-full bg-gray-500" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">
                            {locations.filter(l => l.status === "inactive").length}
                        </div>
                        <p className="text-xs text-muted-foreground">
                            Temporarily closed
                        </p>
                    </CardContent>
                </Card>
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium">Under Construction</CardTitle>
                        <div className="h-2 w-2 rounded-full bg-yellow-500" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">
                            {locations.filter(l => l.status === "under_construction").length}
                        </div>
                        <p className="text-xs text-muted-foreground">
                            Being set up
                        </p>
                    </CardContent>
                </Card>
            </div>

            {/* Locations Table */}
            <LocationTable
                data={locations}
                pagination={pagination}
                isLoading={isLoading}
                onView={handleViewLocation}
                onEdit={handleEditLocation}
                onDelete={handleDeleteLocationClick}
                onPageChange={handlePageChange}
                onQueryChange={handleQueryChange}
            />

            {/* Location Form Dialog */}
            <Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
                <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>
                            {selectedLocation ? "Edit Location" : "Add New Location"}
                        </DialogTitle>
                        <DialogDescription>
                            {selectedLocation
                                ? "Update the location information below."
                                : "Enter the details for the new location."}
                        </DialogDescription>
                    </DialogHeader>
                    <LocationForm
                        initialData={selectedLocation || undefined}
                        onSubmit={handleFormSubmit}
                        onCancel={handleFormCancel}
                        isLoading={isLoading}
                        title={selectedLocation ? "Edit Location" : "Add New Location"}
                        // Pass parent locations for hierarchical selection
                        parentLocations={locations.map(l => ({
                            id: l.id,
                            name: l.name,
                            tid: l.tid,
                        })).filter(l => l.id !== selectedLocation?.id)} // Exclude current location from parent options
                    />
                </DialogContent>
            </Dialog>

            {/* Delete Confirmation Dialog */}
            <AlertDialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Are you sure?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This action cannot be undone. This will permanently delete the location
                            "{selectedLocation?.name}" ({selectedLocation?.tid}).
                            {selectedLocation && (
                                <span className="block mt-2 text-amber-600">
                                    Warning: Make sure there are no assets or child locations associated with this location before deleting.
                                </span>
                            )}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={isLoading}>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={handleDeleteLocation}
                            disabled={isLoading}
                            className="bg-red-600 hover:bg-red-700"
                        >
                            Delete
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}