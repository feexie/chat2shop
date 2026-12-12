import { Suspense } from "react";
import { requireVendor } from "@/lib/auth";
import { listCategories } from "@/lib/categories";
import { AddCategoryForm, CategoryList } from "./category-forms";

export default function CategoriesPage() {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold">Categories</h1>
        <p className="text-gray-600">Group your products so buyers and your assistant find them fast.</p>
      </div>
      <Suspense fallback={<p className="text-gray-500">Loading categories…</p>}>
        <Categories />
      </Suspense>
    </div>
  );
}

async function Categories() {
  await requireVendor();
  const categories = await listCategories();
  return (
    <>
      <div className="rounded-2xl border border-line bg-white p-4">
        <AddCategoryForm />
      </div>
      <CategoryList categories={categories} />
    </>
  );
}
