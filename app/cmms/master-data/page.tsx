"use client";

import { useState, useEffect } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
    MapPin,
    Package,
    Settings,
    Users,
    Clock,
    TrendingUp,
    AlertTriangle,
    CheckCircle,
    Activity
} from "lucide-react";
import Link from "next/link";

interface StatsData {
    locations: {
        total: number;
        active: number;
        inactive: number;
        underConstruction: number;
        decommissioned: number;
    };
    assetCategories: {
        total: number;
        active: number;
        inactive: number;
    };
    assets: {
        total: number;
        operational: number;
        down: number;
        underMaintenance: number;
        retired: number;
    };
    userProfiles: {
        total: number;
        admin: number;
        manager: number;
        supervisor: number;
        technician: number;
        viewer: number;
    };
    slaMatrix: {
        total: number;
        active: number;
    };
}

export default function MasterDataOverview() {
    const [stats, setStats] = useState<StatsData | null>(null);
    const [isLoading, setIsLoading] = useState(false);

    // Fetch statistics data
    useEffect(() => {
        const fetchStats = async () => {
            setIsLoading(true);
            try {
                // In a real implementation, you'd create a single API endpoint to get all stats
                // For now, we'll mock the data
                const mockStats: StatsData = {
                    locations: {
                        total: 156,
                        active: 142,
                        inactive: 8,
                        underConstruction: 4,
                        decommissioned: 2,
                    },
                    assetCategories: {
                        total: 24,
                        active: 22,
                        inactive: 2,
                    },
                    assets: {
                        total: 1847,
                        operational: 1654,
                        down: 67,
                        underMaintenance: 89,
                        retired: 37,
                    },
                    userProfiles: {
                        total: 48,
                        admin: 3,
                        manager: 5,
                        supervisor: 8,
                        technician: 25,
                        viewer: 7,
                    },
                    slaMatrix: {
                        total: 8,
                        active: 8,
                    },
                };

                // Simulate API delay
                await new Promise(resolve => setTimeout(resolve, 1000));
                setStats(mockStats);
            } catch (error) {
                console.error("Error fetching stats:", error);
            } finally {
                setIsLoading(false);
            }
        };

        fetchStats();
    }, []);

    const statusColors = {
        active: "bg-green-100 text-green-800",
        inactive: "bg-gray-100 text-gray-800",
        operational: "bg-green-100 text-green-800",
        down: "bg-red-100 text-red-800",
        underMaintenance: "bg-yellow-100 text-yellow-800",
        retired: "bg-gray-100 text-gray-800",
        underConstruction: "bg-blue-100 text-blue-800",
        decommissioned: "bg-red-100 text-red-800",
    };

    if (isLoading) {
        return (
            <div className="space-y-6">
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                    {[...Array(5)].map((_, i) => (
                        <Card key={i} className="animate-pulse">
                            <CardHeader className="pb-2">
                                <div className="h-4 bg-gray-200 rounded w-3/4"></div>
                            </CardHeader>
                            <CardContent>
                                <div className="h-8 bg-gray-200 rounded w-1/2 mb-2"></div>
                                <div className="h-3 bg-gray-200 rounded w-full"></div>
                            </CardContent>
                        </Card>
                    ))}
                </div>
            </div>
        );
    }

    if (!stats) {
        return (
            <div className="text-center py-12">
                <Activity className="mx-auto h-12 w-12 text-gray-400" />
                <h3 className="mt-2 text-sm font-semibold text-gray-900">No data available</h3>
                <p className="mt-1 text-sm text-gray-500">
                    Unable to load master data statistics.
                </p>
            </div>
        );
    }

    return (
        <div className="space-y-6">
            {/* Quick Actions */}
            <div className="flex flex-wrap gap-4">
                <Link href="/cmms/master-data/locations">
                    <Button>
                        <MapPin className="mr-2 h-4 w-4" />
                        Add Location
                    </Button>
                </Link>
                <Link href="/cmms/master-data/assets">
                    <Button variant="outline">
                        <Settings className="mr-2 h-4 w-4" />
                        Register Asset
                    </Button>
                </Link>
                <Link href="/cmms/master-data/user-profiles">
                    <Button variant="outline">
                        <Users className="mr-2 h-4 w-4" />
                        Add User
                    </Button>
                </Link>
            </div>

            {/* Statistics Cards */}
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-5">
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium">Total Locations</CardTitle>
                        <MapPin className="h-4 w-4 text-muted-foreground" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">{stats.locations.total}</div>
                        <p className="text-xs text-muted-foreground">
                            {stats.locations.active} active sites
                        </p>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium">Asset Categories</CardTitle>
                        <Package className="h-4 w-4 text-muted-foreground" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">{stats.assetCategories.total}</div>
                        <p className="text-xs text-muted-foreground">
                            {stats.assetCategories.active} active categories
                        </p>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium">Total Assets</CardTitle>
                        <Settings className="h-4 w-4 text-muted-foreground" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">{stats.assets.total}</div>
                        <p className="text-xs text-muted-foreground">
                            {stats.assets.operational} operational
                        </p>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium">Team Members</CardTitle>
                        <Users className="h-4 w-4 text-muted-foreground" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">{stats.userProfiles.total}</div>
                        <p className="text-xs text-muted-foreground">
                            {stats.userProfiles.technician} technicians
                        </p>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium">SLA Rules</CardTitle>
                        <Clock className="h-4 w-4 text-muted-foreground" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">{stats.slaMatrix.total}</div>
                        <p className="text-xs text-muted-foreground">
                            {stats.slaMatrix.active} active rules
                        </p>
                    </CardContent>
                </Card>
            </div>

            {/* Detailed Status Breakdown */}
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                {/* Locations Status */}
                <Card>
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2">
                            <MapPin className="h-5 w-5" />
                            Locations Status
                        </CardTitle>
                        <CardDescription>
                            Breakdown of all locations by status
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3">
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <Badge className={statusColors.active}>Active</Badge>
                                <span className="text-sm">Operational sites</span>
                            </div>
                            <span className="font-medium">{stats.locations.active}</span>
                        </div>
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <Badge className={statusColors.inactive}>Inactive</Badge>
                                <span className="text-sm">Temporarily closed</span>
                            </div>
                            <span className="font-medium">{stats.locations.inactive}</span>
                        </div>
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <Badge className={statusColors.underConstruction}>Under Construction</Badge>
                                <span className="text-sm">Being set up</span>
                            </div>
                            <span className="font-medium">{stats.locations.underConstruction}</span>
                        </div>
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <Badge className={statusColors.decommissioned}>Decommissioned</Badge>
                                <span className="text-sm">Retired sites</span>
                            </div>
                            <span className="font-medium">{stats.locations.decommissioned}</span>
                        </div>
                    </CardContent>
                </Card>

                {/* Assets Status */}
                <Card>
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2">
                            <Settings className="h-5 w-5" />
                            Assets Status
                        </CardTitle>
                        <CardDescription>
                            Current status of all registered assets
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3">
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <CheckCircle className="h-4 w-4 text-green-600" />
                                <span className="text-sm">Operational</span>
                            </div>
                            <span className="font-medium text-green-600">{stats.assets.operational}</span>
                        </div>
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <AlertTriangle className="h-4 w-4 text-red-600" />
                                <span className="text-sm">Down</span>
                            </div>
                            <span className="font-medium text-red-600">{stats.assets.down}</span>
                        </div>
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <Clock className="h-4 w-4 text-yellow-600" />
                                <span className="text-sm">Under Maintenance</span>
                            </div>
                            <span className="font-medium text-yellow-600">{stats.assets.underMaintenance}</span>
                        </div>
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <Badge className={statusColors.retired}>Retired</Badge>
                                <span className="text-sm">Out of service</span>
                            </div>
                            <span className="font-medium">{stats.assets.retired}</span>
                        </div>
                    </CardContent>
                </Card>

                {/* Team Composition */}
                <Card>
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2">
                            <Users className="h-5 w-5" />
                            Team Composition
                        </CardTitle>
                        <CardDescription>
                            Distribution of team members by role
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3">
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <Badge variant="secondary">Admin</Badge>
                                <span className="text-sm">System administrators</span>
                            </div>
                            <span className="font-medium">{stats.userProfiles.admin}</span>
                        </div>
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <Badge variant="secondary">Manager</Badge>
                                <span className="text-sm">Operations managers</span>
                            </div>
                            <span className="font-medium">{stats.userProfiles.manager}</span>
                        </div>
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <Badge variant="secondary">Supervisor</Badge>
                                <span className="text-sm">Team supervisors</span>
                            </div>
                            <span className="font-medium">{stats.userProfiles.supervisor}</span>
                        </div>
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <Badge variant="secondary">Technician</Badge>
                                <span className="text-sm">Field technicians</span>
                            </div>
                            <span className="font-medium">{stats.userProfiles.technician}</span>
                        </div>
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <Badge variant="secondary">Viewer</Badge>
                                <span className="text-sm">Read-only users</span>
                            </div>
                            <span className="font-medium">{stats.userProfiles.viewer}</span>
                        </div>
                    </CardContent>
                </Card>
            </div>

            {/* System Health Indicators */}
            <Card>
                <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                        <TrendingUp className="h-5 w-5" />
                        System Health Overview
                    </CardTitle>
                    <CardDescription>
                        Key performance indicators for your CMMS system
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                        <div className="text-center p-4 border rounded-lg">
                            <div className="text-2xl font-bold text-green-600">
                                {((stats.assets.operational / stats.assets.total) * 100).toFixed(1)}%
                            </div>
                            <p className="text-sm text-muted-foreground">Asset Uptime</p>
                        </div>
                        <div className="text-center p-4 border rounded-lg">
                            <div className="text-2xl font-bold text-blue-600">
                                {((stats.locations.active / stats.locations.total) * 100).toFixed(1)}%
                            </div>
                            <p className="text-sm text-muted-foreground">Site Coverage</p>
                        </div>
                        <div className="text-center p-4 border rounded-lg">
                            <div className="text-2xl font-bold text-purple-600">
                                {stats.slaMatrix.total}
                            </div>
                            <p className="text-sm text-muted-foreground">SLA Rules Active</p>
                        </div>
                        <div className="text-center p-4 border rounded-lg">
                            <div className="text-2xl font-bold text-orange-600">
                                {((stats.userProfiles.technician / stats.userProfiles.total) * 100).toFixed(1)}%
                            </div>
                            <p className="text-sm text-muted-foreground">Technical Staff</p>
                        </div>
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}