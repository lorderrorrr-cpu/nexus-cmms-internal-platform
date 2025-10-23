"use client";

import { useState, useEffect } from "react";
import {
    ColumnDef,
    ColumnFiltersState,
    SortingState,
    VisibilityState,
    flexRender,
    getCoreRowModel,
    getFilteredRowModel,
    getPaginationRowModel,
    getSortedRowModel,
    useReactTable,
} from "@tanstack/react-table";
import { ArrowUpDown, ChevronDown, MoreHorizontal, Eye, Edit, Trash2, MapPin } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
    DropdownMenu,
    DropdownMenuCheckboxItem,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LocationQuery } from "@/lib/validations/cmms";

// This would come from your API types
interface Location {
    id: string;
    tid: string;
    name: string;
    address?: string;
    city?: string;
    province?: string;
    status: "active" | "inactive" | "under_construction" | "decommissioned";
    picName?: string;
    picContact?: string;
    createdAt: string;
    updatedAt: string;
}

interface LocationTableProps {
    data: Location[];
    pagination: {
        page: number;
        limit: number;
        total: number;
        totalPages: number;
        hasNext: boolean;
        hasPrev: boolean;
    };
    isLoading?: boolean;
    onView?: (location: Location) => void;
    onEdit?: (location: Location) => void;
    onDelete?: (location: Location) => void;
    onPageChange?: (page: number) => void;
    onQueryChange?: (query: LocationQuery) => void;
}

const statusColors = {
    active: "bg-green-100 text-green-800",
    inactive: "bg-gray-100 text-gray-800",
    under_construction: "bg-yellow-100 text-yellow-800",
    decommissioned: "bg-red-100 text-red-800",
};

const statusLabels = {
    active: "Active",
    inactive: "Inactive",
    under_construction: "Under Construction",
    decommissioned: "Decommissioned",
};

export function LocationTable({
    data,
    pagination,
    isLoading = false,
    onView,
    onEdit,
    onDelete,
    onPageChange,
    onQueryChange,
}: LocationTableProps) {
    const [sorting, setSorting] = useState<SortingState>([
        { id: "createdAt", desc: true },
    ]);
    const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
    const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
    const [rowSelection, setRowSelection] = useState({});
    const [searchTerm, setSearchTerm] = useState("");

    const columns: ColumnDef<Location>[] = [
        {
            accessorKey: "tid",
            header: ({ column }) => (
                <Button
                    variant="ghost"
                    onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
                    disabled={isLoading}
                >
                    TID
                    <ArrowUpDown className="ml-2 h-4 w-4" />
                </Button>
            ),
            cell: ({ row }) => (
                <div className="font-medium">{row.getValue("tid")}</div>
            ),
        },
        {
            accessorKey: "name",
            header: ({ column }) => (
                <Button
                    variant="ghost"
                    onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
                    disabled={isLoading}
                >
                    Location Name
                    <ArrowUpDown className="ml-2 h-4 w-4" />
                </Button>
            ),
            cell: ({ row }) => (
                <div className="max-w-[200px] truncate" title={row.getValue("name")}>
                    {row.getValue("name")}
                </div>
            ),
        },
        {
            accessorKey: "address",
            header: "Address",
            cell: ({ row }) => {
                const address = row.getValue("address") as string;
                const city = row.original.city;
                const province = row.original.province;

                const fullAddress = [address, city, province].filter(Boolean).join(", ");

                return (
                    <div className="max-w-[250px] truncate" title={fullAddress}>
                        {fullAddress || "-"}
                    </div>
                );
            },
        },
        {
            accessorKey: "status",
            header: "Status",
            cell: ({ row }) => {
                const status = row.getValue("status") as keyof typeof statusColors;
                return (
                    <Badge className={statusColors[status]}>
                        {statusLabels[status]}
                    </Badge>
                );
            },
            filterFn: (row, id, value) => {
                return value.includes(row.getValue(id));
            },
        },
        {
            accessorKey: "picName",
            header: "PIC",
            cell: ({ row }) => {
                const picName = row.getValue("picName") as string;
                const picContact = row.original.picContact;

                return (
                    <div>
                        {picName ? (
                            <div>
                                <div className="font-medium">{picName}</div>
                                {picContact && (
                                    <div className="text-sm text-muted-foreground">{picContact}</div>
                                )}
                            </div>
                        ) : (
                            <span className="text-muted-foreground">-</span>
                        )}
                    </div>
                );
            },
        },
        {
            accessorKey: "createdAt",
            header: ({ column }) => (
                <Button
                    variant="ghost"
                    onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
                    disabled={isLoading}
                >
                    Created
                    <ArrowUpDown className="ml-2 h-4 w-4" />
                </Button>
            ),
            cell: ({ row }) => {
                const date = new Date(row.getValue("createdAt"));
                return <div>{date.toLocaleDateString()}</div>;
            },
        },
        {
            id: "actions",
            enableHiding: false,
            cell: ({ row }) => {
                const location = row.original;

                return (
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button variant="ghost" className="h-8 w-8 p-0" disabled={isLoading}>
                                <span className="sr-only">Open menu</span>
                                <MoreHorizontal className="h-4 w-4" />
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                            <DropdownMenuLabel>Actions</DropdownMenuLabel>
                            <DropdownMenuItem
                                onClick={() => onView?.(location)}
                                disabled={isLoading}
                            >
                                <Eye className="mr-2 h-4 w-4" />
                                View Details
                            </DropdownMenuItem>
                            <DropdownMenuItem
                                onClick={() => onEdit?.(location)}
                                disabled={isLoading}
                            >
                                <Edit className="mr-2 h-4 w-4" />
                                Edit
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                                onClick={() => onDelete?.(location)}
                                disabled={isLoading}
                                className="text-red-600"
                            >
                                <Trash2 className="mr-2 h-4 w-4" />
                                Delete
                            </DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                );
            },
        },
    ];

    const table = useReactTable({
        data,
        columns,
        onSortingChange: setSorting,
        onColumnFiltersChange: setColumnFilters,
        getCoreRowModel: getCoreRowModel(),
        getPaginationRowModel: getPaginationRowModel(),
        getSortedRowModel: getSortedRowModel(),
        getFilteredRowModel: getFilteredRowModel(),
        onColumnVisibilityChange: setColumnVisibility,
        onRowSelectionChange: setRowSelection,
        state: {
            sorting,
            columnFilters,
            columnVisibility,
            rowSelection,
        },
        manualPagination: true,
        manualSorting: true,
        pageCount: pagination.totalPages,
    });

    // Handle search
    useEffect(() => {
        const timeoutId = setTimeout(() => {
            if (onQueryChange) {
                onQueryChange({
                    ...columnFilters.reduce((acc, filter) => {
                        acc[filter.id as keyof LocationQuery] = filter.value as any;
                        return acc;
                    }, {} as LocationQuery),
                    search: searchTerm,
                    page: 1,
                    limit: pagination.limit,
                });
            }
        }, 300);

        return () => clearTimeout(timeoutId);
    }, [searchTerm, columnFilters, pagination.limit]);

    // Handle sorting
    useEffect(() => {
        if (onQueryChange && sorting[0]) {
            onQueryChange({
                search: searchTerm,
                sortBy: sorting[0].id,
                sortOrder: sorting[0].desc ? "desc" : "asc",
                page: pagination.page,
                limit: pagination.limit,
            });
        }
    }, [sorting]);

    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-2">
                    <MapPin className="h-5 w-5" />
                    Locations ({pagination.total})
                </CardTitle>
                <CardDescription>
                    Manage your organization's locations and sites.
                </CardDescription>
            </CardHeader>
            <CardContent>
                <div className="space-y-4">
                    {/* Search and Filters */}
                    <div className="flex flex-col sm:flex-row gap-4">
                        <div className="flex-1">
                            <Input
                                placeholder="Search locations..."
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                disabled={isLoading}
                                className="max-w-sm"
                            />
                        </div>
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button variant="outline" className="ml-auto" disabled={isLoading}>
                                    Columns <ChevronDown className="ml-2 h-4 w-4" />
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                                {table
                                    .getAllColumns()
                                    .filter((column) => column.getCanHide())
                                    .map((column) => {
                                        return (
                                            <DropdownMenuCheckboxItem
                                                key={column.id}
                                                className="capitalize"
                                                checked={column.getIsVisible()}
                                                onCheckedChange={(value) =>
                                                    column.toggleVisibility(!!value)
                                                }
                                            >
                                                {column.id}
                                            </DropdownMenuCheckboxItem>
                                        );
                                    })}
                            </DropdownMenuContent>
                        </DropdownMenu>
                    </div>

                    {/* Status Filter */}
                    <div className="flex gap-2">
                        {(["active", "inactive", "under_construction", "decommissioned"] as const).map(
                            (status) => (
                                <Button
                                    key={status}
                                    variant={
                                        columnFilters.find((f) => f.id === "status")?.value === status
                                            ? "default"
                                            : "outline"
                                    }
                                    size="sm"
                                    onClick={() => {
                                        const currentFilter = columnFilters.find((f) => f.id === "status");
                                        if (currentFilter?.value === status) {
                                            // Remove filter
                                            setColumnFilters(
                                                columnFilters.filter((f) => f.id !== "status")
                                            );
                                        } else {
                                            // Add/update filter
                                            setColumnFilters(
                                                columnFilters
                                                    .filter((f) => f.id !== "status")
                                                    .concat({ id: "status", value: status })
                                            );
                                        }
                                    }}
                                    disabled={isLoading}
                                >
                                    <Badge className={statusColors[status]} variant="secondary">
                                        {statusLabels[status]}
                                    </Badge>
                                </Button>
                            )
                        )}
                    </div>

                    {/* Table */}
                    <div className="rounded-md border">
                        <Table>
                            <TableHeader>
                                {table.getHeaderGroups().map((headerGroup) => (
                                    <TableRow key={headerGroup.id}>
                                        {headerGroup.headers.map((header) => (
                                            <TableHead key={header.id}>
                                                {header.isPlaceholder
                                                    ? null
                                                    : flexRender(
                                                        header.column.columnDef.header,
                                                        header.getContext()
                                                    )}
                                            </TableHead>
                                        ))}
                                    </TableRow>
                                ))}
                            </TableHeader>
                            <TableBody>
                                {isLoading ? (
                                    <TableRow>
                                        <TableCell colSpan={columns.length} className="h-24 text-center">
                                            Loading...
                                        </TableCell>
                                    </TableRow>
                                ) : table.getRowModel().rows?.length ? (
                                    table.getRowModel().rows.map((row) => (
                                        <TableRow
                                            key={row.id}
                                            data-state={row.getIsSelected() && "selected"}
                                        >
                                            {row.getVisibleCells().map((cell) => (
                                                <TableCell key={cell.id}>
                                                    {flexRender(
                                                        cell.column.columnDef.cell,
                                                        cell.getContext()
                                                    )}
                                                </TableCell>
                                            ))}
                                        </TableRow>
                                    ))
                                ) : (
                                    <TableRow>
                                        <TableCell colSpan={columns.length} className="h-24 text-center">
                                            No locations found.
                                        </TableCell>
                                    </TableRow>
                                )}
                            </TableBody>
                        </Table>
                    </div>

                    {/* Pagination */}
                    <div className="flex items-center justify-between space-x-2 py-4">
                        <div className="text-sm text-muted-foreground">
                            Showing {((pagination.page - 1) * pagination.limit) + 1} to{" "}
                            {Math.min(pagination.page * pagination.limit, pagination.total)} of{" "}
                            {pagination.total} locations
                        </div>
                        <div className="flex items-center space-x-2">
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => onPageChange?.(pagination.page - 1)}
                                disabled={!pagination.hasPrev || isLoading}
                            >
                                Previous
                            </Button>
                            <div className="flex items-center space-x-1">
                                <span className="text-sm font-medium">
                                    Page {pagination.page} of {pagination.totalPages}
                                </span>
                            </div>
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => onPageChange?.(pagination.page + 1)}
                                disabled={!pagination.hasNext || isLoading}
                            >
                                Next
                            </Button>
                        </div>
                    </div>
                </div>
            </CardContent>
        </Card>
    );
}