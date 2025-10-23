"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
    MapPin,
    Package,
    Settings,
    Users,
    Clock,
    LayoutDashboard,
    ChevronRight
} from "lucide-react";

const navigation = [
    {
        name: "Overview",
        href: "/cmms/master-data",
        icon: LayoutDashboard,
        description: "Master data statistics and summary",
    },
    {
        name: "Locations",
        href: "/cmms/master-data/locations",
        icon: MapPin,
        description: "Manage sites and facilities",
    },
    {
        name: "Asset Categories",
        href: "/cmms/master-data/asset-categories",
        icon: Package,
        description: "Equipment categories and types",
    },
    {
        name: "Assets",
        href: "/cmms/master-data/assets",
        icon: Settings,
        description: "Individual equipment and devices",
    },
    {
        name: "SLA Matrix",
        href: "/cmms/master-data/sla-matrix",
        icon: Clock,
        description: "Service level agreements",
    },
    {
        name: "User Profiles",
        href: "/cmms/master-data/user-profiles",
        icon: Users,
        description: "Team members and roles",
    },
];

export default function MasterDataLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    const pathname = usePathname();

    return (
        <div className="container mx-auto py-6">
            {/* Header */}
            <div className="mb-8">
                <h1 className="text-3xl font-bold tracking-tight">Master Data Management</h1>
                <p className="text-muted-foreground">
                    Configure and manage the foundational data for your CMMS system.
                </p>
            </div>

            {/* Navigation Grid */}
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 mb-8">
                {navigation.map((item) => {
                    const isActive = pathname === item.href;

                    return (
                        <Link key={item.name} href={item.href}>
                            <Card className={cn(
                                "transition-all duration-200 hover:shadow-md cursor-pointer",
                                isActive && "ring-2 ring-primary bg-primary/5"
                            )}>
                                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                                    <CardTitle className="text-sm font-medium">
                                        {item.name}
                                    </CardTitle>
                                    <item.icon className={cn(
                                        "h-4 w-4",
                                        isActive ? "text-primary" : "text-muted-foreground"
                                    )} />
                                </CardHeader>
                                <CardContent>
                                    <p className="text-xs text-muted-foreground mb-3">
                                        {item.description}
                                    </p>
                                    <div className="flex items-center text-xs text-primary">
                                        {isActive ? "Currently viewing" : "Navigate"}
                                        <ChevronRight className="ml-1 h-3 w-3" />
                                    </div>
                                </CardContent>
                            </Card>
                        </Link>
                    );
                })}
            </div>

            {/* Page Content */}
            <div className="min-h-[400px]">
                {children}
            </div>
        </div>
    );
}