"use client";

import { useState, useEffect } from "react";
import { Plus, Package, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

interface AssetCategory {
    id: string;
    name: string;
    code: string;
    description?: string;
    level: number;
    isActive: boolean;
    parentId?: string;
    createdAt: string;
    updatedAt: string;
    parent?: {
        id: string;
        name: string;
        code: string;
    };
}

interface CategoryFormData {
    name: string;
    code: string;
    description?: string;
    parentId?: string;
}

export default function AssetCategoriesPage() {
    const router = useRouter();
    const [categories, setCategories] = useState<AssetCategory[]>([]);
    const [isLoading, setIsLoading] = useState(false);
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [selectedCategory, setSelectedCategory] = useState<AssetCategory | null>(null);
    const [formData, setFormData] = useState<CategoryFormData>({
        name: "",
        code: "",
        description: "",
        parentId: "",
    });

    // Fetch categories
    const fetchCategories = async () => {
        setIsLoading(true);
        try {
            const response = await fetch("/api/cmms/asset-categories?limit=100");
            if (!response.ok) {
                throw new Error("Failed to fetch categories");
            }
            const data = await response.json();
            setCategories(data.data || []);
        } catch (error) {
            console.error("Error fetching categories:", error);
            toast.error("Failed to load categories");
        } finally {
            setIsLoading(false);
        }
    };

    // Handle form submission
    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsLoading(true);

        try {
            const url = selectedCategory
                ? `/api/cmms/asset-categories/${selectedCategory.id}`
                : "/api/cmms/asset-categories";
            const method = selectedCategory ? "PUT" : "POST";

            const response = await fetch(url, {
                method,
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify(formData),
            });

            if (!response.ok) {
                const error = await response.json();
                throw new Error(error.error || "Failed to save category");
            }

            toast.success(`Category ${selectedCategory ? "updated" : "created"} successfully`);
            setIsFormOpen(false);
            setSelectedCategory(null);
            setFormData({ name: "", code: "", description: "", parentId: "" });
            await fetchCategories();
        } catch (error) {
            console.error("Error saving category:", error);
            toast.error(error instanceof Error ? error.message : "Failed to save category");
        } finally {
            setIsLoading(false);
        }
    };

    // Handle edit
    const handleEdit = (category: AssetCategory) => {
        setSelectedCategory(category);
        setFormData({
            name: category.name,
            code: category.code,
            description: category.description || "",
            parentId: category.parentId || "",
        });
        setIsFormOpen(true);
    };

    // Handle delete
    const handleDelete = async (category: AssetCategory) => {
        if (!confirm(`Are you sure you want to delete "${category.name}"?`)) {
            return;
        }

        try {
            const response = await fetch(`/api/cmms/asset-categories/${category.id}`, {
                method: "DELETE",
            });

            if (!response.ok) {
                const error = await response.json();
                throw new Error(error.error || "Failed to delete category");
            }

            toast.success("Category deleted successfully");
            await fetchCategories();
        } catch (error) {
            console.error("Error deleting category:", error);
            toast.error(error instanceof Error ? error.message : "Failed to delete category");
        }
    };

    // Initial load
    useEffect(() => {
        fetchCategories();
    }, []);

    // Build hierarchy tree
    const buildHierarchy = (categories: AssetCategory[]): AssetCategory[] => {
        const categoryMap = new Map();
        const roots: AssetCategory[] = [];

        // Create map
        categories.forEach(category => {
            categoryMap.set(category.id, { ...category, children: [] });
        });

        // Build tree
        categories.forEach(category => {
            const node = categoryMap.get(category.id);
            if (category.parentId) {
                const parent = categoryMap.get(category.parentId);
                if (parent) {
                    parent.children = parent.children || [];
                    parent.children.push(node);
                }
            } else {
                roots.push(node);
            }
        });

        return roots;
    };

    const renderCategory = (category: any, level = 0) => {
        const hasChildren = category.children && category.children.length > 0;

        return (
            <div key={category.id} className="border rounded-lg p-4 mb-2">
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <div style={{ marginLeft: `${level * 20}px` }}>
                            <Package className="h-5 w-5 text-muted-foreground" />
                        </div>
                        <div>
                            <div className="flex items-center gap-2">
                                <h4 className="font-medium">{category.name}</h4>
                                <Badge variant="secondary">{category.code}</Badge>
                                <Badge className={category.isActive ? "bg-green-100 text-green-800" : "bg-gray-100 text-gray-800"}>
                                    {category.isActive ? "Active" : "Inactive"}
                                </Badge>
                                {hasChildren && (
                                    <Badge variant="outline">{category.children.length} subcategories</Badge>
                                )}
                            </div>
                            {category.description && (
                                <p className="text-sm text-muted-foreground mt-1">{category.description}</p>
                            )}
                            {category.parent && (
                                <p className="text-xs text-muted-foreground">
                                    Parent: {category.parent.name} ({category.parent.code})
                                </p>
                            )}
                        </div>
                    </div>
                    <div className="flex items-center gap-2">
                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleEdit(category)}
                            disabled={isLoading}
                        >
                            Edit
                        </Button>
                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleDelete(category)}
                            disabled={isLoading}
                            className="text-red-600 hover:text-red-700"
                        >
                            Delete
                        </Button>
                    </div>
                </div>
                {hasChildren && (
                    <div className="mt-3">
                        {category.children.map((child: any) => renderCategory(child, level + 1))}
                    </div>
                )}
            </div>
        );
    };

    const hierarchy = buildHierarchy(categories);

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
                    <h1 className="text-3xl font-bold tracking-tight">Asset Categories</h1>
                    <p className="text-muted-foreground">
                        Manage hierarchical categorization of your equipment and assets.
                    </p>
                </div>
                <Button onClick={() => setIsFormOpen(true)} disabled={isLoading}>
                    <Plus className="mr-2 h-4 w-4" />
                    Add Category
                </Button>
            </div>

            {/* Statistics */}
            <div className="grid gap-4 md:grid-cols-3">
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium">Total Categories</CardTitle>
                        <Package className="h-4 w-4 text-muted-foreground" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">{categories.length}</div>
                        <p className="text-xs text-muted-foreground">
                            {categories.filter(c => c.isActive).length} active
                        </p>
                    </CardContent>
                </Card>
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium">Hierarchy Levels</CardTitle>
                        <div className="h-4 w-4 text-muted-foreground" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">
                            {Math.max(...categories.map(c => c.level), 0)}
                        </div>
                        <p className="text-xs text-muted-foreground">
                            Maximum depth
                        </p>
                    </CardContent>
                </Card>
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium">Root Categories</CardTitle>
                        <div className="h-4 w-4 text-muted-foreground" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">
                            {categories.filter(c => !c.parentId).length}
                        </div>
                        <p className="text-xs text-muted-foreground">
                            Top-level categories
                        </p>
                    </CardContent>
                </Card>
            </div>

            {/* Categories Hierarchy */}
            <Card>
                <CardHeader>
                    <CardTitle>Category Hierarchy</CardTitle>
                    <CardDescription>
                        Hierarchical view of all asset categories and their relationships.
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    {isLoading ? (
                        <div className="text-center py-12">
                            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto"></div>
                            <p className="mt-2 text-sm text-muted-foreground">Loading categories...</p>
                        </div>
                    ) : hierarchy.length > 0 ? (
                        <div>
                            {hierarchy.map(category => renderCategory(category))}
                        </div>
                    ) : (
                        <div className="text-center py-12">
                            <Package className="mx-auto h-12 w-12 text-gray-400" />
                            <h3 className="mt-2 text-sm font-semibold text-gray-900">No categories</h3>
                            <p className="mt-1 text-sm text-gray-500">
                                Get started by creating your first asset category.
                            </p>
                            <div className="mt-6">
                                <Button onClick={() => setIsFormOpen(true)} disabled={isLoading}>
                                    <Plus className="mr-2 h-4 w-4" />
                                    Add Category
                                </Button>
                            </div>
                        </div>
                    )}
                </CardContent>
            </Card>

            {/* Category Form Dialog */}
            <Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle>
                            {selectedCategory ? "Edit Category" : "Add New Category"}
                        </DialogTitle>
                        <DialogDescription>
                            {selectedCategory
                                ? "Update the category information below."
                                : "Enter the details for the new category."}
                        </DialogDescription>
                    </DialogHeader>
                    <form onSubmit={handleSubmit} className="space-y-4">
                        <div>
                            <Label htmlFor="name">Category Name *</Label>
                            <Input
                                id="name"
                                value={formData.name}
                                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                placeholder="e.g., Network Equipment"
                                required
                                disabled={isLoading}
                            />
                        </div>
                        <div>
                            <Label htmlFor="code">Category Code *</Label>
                            <Input
                                id="code"
                                value={formData.code}
                                onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                                placeholder="e.g., NET"
                                required
                                disabled={isLoading}
                            />
                        </div>
                        <div>
                            <Label htmlFor="description">Description</Label>
                            <Textarea
                                id="description"
                                value={formData.description}
                                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                                placeholder="Brief description of this category"
                                rows={3}
                                disabled={isLoading}
                            />
                        </div>
                        <div>
                            <Label htmlFor="parentId">Parent Category</Label>
                            <Select
                                value={formData.parentId}
                                onValueChange={(value) => setFormData({ ...formData, parentId: value })}
                                disabled={isLoading}
                            >
                                <SelectTrigger>
                                    <SelectValue placeholder="Select parent category (optional)" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="">No Parent (Root Category)</SelectItem>
                                    {categories
                                        .filter(c => c.id !== selectedCategory?.id)
                                        .map((category) => (
                                            <SelectItem key={category.id} value={category.id}>
                                                {category.code} - {category.name}
                                            </SelectItem>
                                        ))}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="flex justify-end gap-3 pt-4">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => {
                                    setIsFormOpen(false);
                                    setSelectedCategory(null);
                                    setFormData({ name: "", code: "", description: "", parentId: "" });
                                }}
                                disabled={isLoading}
                            >
                                Cancel
                            </Button>
                            <Button type="submit" disabled={isLoading}>
                                {isLoading ? "Saving..." : "Save Category"}
                            </Button>
                        </div>
                    </form>
                </DialogContent>
            </Dialog>
        </div>
    );
}