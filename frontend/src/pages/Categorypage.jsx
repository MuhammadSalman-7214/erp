import { useState, useEffect, useMemo } from "react";
import { PackageX, Pencil, Plus, Search, Trash2 } from "lucide-react";
import RowActionsMenu from "../Components/RowActionsMenu";
import ConfirmModal from "../Components/ConfirmModal";
import { useDispatch, useSelector } from "react-redux";
import {
  gettingallCategory,
  CreateCategory,
  RemoveCategory,
  SearchCategory,
  UpdateCategory,
} from "../features/categorySlice";
import toast from "react-hot-toast";
import NoData from "../Components/NoData";
import { sortByDateValue } from "../lib/dateFormat";
import { validateTextInput } from "../lib/formValidation";
import { Button } from "../UI";
import TablePagination from "../UI/TablePagination";
import DrawerPanel from "../Components/DrawerPanel";

const CATEGORY_GRID = "grid grid-cols-[20px_minmax(160px,1.6fr)_120px_minmax(140px,1fr)_44px] gap-3 px-[22px]";

const categoryNameRule = (value) =>
  validateTextInput(value, "Category name", { required: true, minLength: 2, maxLength: 80 });

function Categorypage() {
  const { getallCategory, searchdata, pagination } = useSelector(
    (state) => state.category,
  );
  const dispatch = useDispatch();
  const [query, setquery] = useState("");
  const [createdAtSort, setCreatedAtSort] = useState("asc");
  const [name, setname] = useState("");
  const [errors, setErrors] = useState({});
  const [isFormVisible, setIsFormVisible] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const PAGE_SIZE = 1000;
  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    dispatch(
      gettingallCategory({
        page: currentPage,
        pageSize: PAGE_SIZE,
        sortDir: createdAtSort,
      }),
    );
  }, [dispatch, currentPage, createdAtSort]);

  useEffect(() => {
    if (query.trim() !== "") {
      const timer = setTimeout(() => {
        dispatch(SearchCategory(query));
      }, 500);

      return () => clearTimeout(timer);
    }

    dispatch(
      gettingallCategory({
        page: currentPage,
        pageSize: PAGE_SIZE,
        sortDir: createdAtSort,
      }),
    );
  }, [query, currentPage, createdAtSort, dispatch]);

  const handleremove = async (categoryId) => {
    dispatch(RemoveCategory(categoryId))
      .unwrap()
      .then(() => {
        toast.success("Category removed successfully");
      })
      .catch((error) => {
        toast.error(error?.message || "Failed to remove category");
      });
  };

  const submitCategory = async (event) => {
    event.preventDefault();
    const nameCheck = validateField("name", name, (value) =>
      validateTextInput(value, "Category name", {
        required: true,
        minLength: 2,
        maxLength: 80,
      }),
    );

    if (!nameCheck.ok) {
      toast.error(nameCheck.message);
      return;
    }

    const CategoryData = { name: nameCheck.value };

    if (selectedProduct) {
      setIsSubmitting(true);
      dispatch(UpdateCategory({ id: selectedProduct.id, data: CategoryData }))
        .unwrap()
        .then((result) => {
          toast.success(result?.offlinePending ? "Saved on this device; waiting to sync" : "Category updated successfully");
          closeForm();
        })
        .catch((err) => {
          toast.error(err?.message || "Update failed");
        })
        .finally(() => setIsSubmitting(false));
    } else {
      setIsSubmitting(true);
      dispatch(CreateCategory(CategoryData))
        .unwrap()
        .then((result) => {
          toast.success(result?.offlinePending ? "Saved on this device; waiting to sync" : "Category added successfully");
          closeForm();
        })
        .catch((err) => {
          toast.error(err?.message || "Category add unsuccessful");
        })
        .finally(() => setIsSubmitting(false));
    }
  };

  const resetForm = () => {
    setname("");
    setErrors({});
  };

  const openForm = (category = null) => {
    setSelectedProduct(category);
    setname(category?.name || "");
    setErrors({});
    setIsFormVisible(true);
  };

  const closeForm = () => {
    setIsFormVisible(false);
    setSelectedProduct(null);
    resetForm();
  };

  const validateField = (field, value, validator) => {
    const result = validator(value);
    setErrors((prev) => ({
      ...prev,
      [field]: result.ok ? "" : result.message,
    }));
    return result;
  };

  const displayCategory = query.trim() !== "" ? searchdata : getallCategory;
  const sortedCategory = useMemo(
    () =>
      sortByDateValue(
        displayCategory || [],
        (category) => category.createdAt,
        createdAtSort,
      ),
    [displayCategory, createdAtSort],
  );

  return (
    <div className="min-h-[92vh] bg-souq-page p-4 sm:p-5">
        <section aria-label="Filters" className="souq-card mb-[15px] flex flex-wrap items-center gap-2.5 !px-3.5 !py-2.5">
          <label className="flex min-h-[48px] min-w-[220px] flex-[2_1_320px] items-center gap-2.5 rounded-xl bg-souq-control px-3.5 focus-within:shadow-[0_0_0_2px_#7A5AF9]">
            <Search size={18} className="shrink-0 text-souq-muted" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setquery(e.target.value)}
              maxLength={120}
              aria-label="Search categories"
              placeholder="Search categories"
              className="min-w-0 flex-1 border-0 bg-transparent text-sm text-souq-ink outline-none placeholder:text-souq-muted focus:ring-0"
            />
          </label>
        </section>

        <section aria-label="Categories" className="souq-card !px-0 !pb-0">
          <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3 px-[22px]">
            <div>
              <h2 className="text-base font-semibold leading-[22px] text-souq-ink">All categories</h2>
              <p className="mt-[3px] text-[12.5px] text-souq-muted">
                {pagination.totalItems || sortedCategory.length} categories · products are grouped by category ·{" "}
                <button
                  type="button"
                  onClick={() => setCreatedAtSort((prev) => (prev === "asc" ? "desc" : "asc"))}
                  className="font-semibold text-souq-blue-ink hover:underline"
                  aria-label="Toggle date order"
                >
                  {createdAtSort === "asc" ? "oldest first" : "newest first"}
                </button>
              </p>
            </div>
            <button
              type="button"
              onClick={() => openForm()}
              className="flex min-h-[46px] items-center gap-2 rounded-xl bg-souq-primary px-5 text-sm font-semibold text-souq-on-brand transition hover:brightness-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-souq-blue-ink"
            >
              <Plus size={18} strokeWidth={2.4} aria-hidden="true" />
              Create category
            </button>
          </div>

          {Array.isArray(displayCategory) && displayCategory.length > 0 ? (
            <div className="overflow-x-auto">
              <div className="min-w-[640px]">
                <div className={`${CATEGORY_GRID} bg-souq-subtle py-[9px] text-[11.5px] font-semibold uppercase leading-4 tracking-[0.06em] text-souq-muted`}>
                  <span className="block h-5 w-5 rounded-md border-[1.5px] border-[#D5DAE0] bg-white" aria-hidden="true" />
                  <span>Category</span>
                  <span className="text-right">Products</span>
                  <span className="text-right">Stock quantity</span>
                  <span className="sr-only">Actions</span>
                </div>
                {sortedCategory.map((category) => {
                  const stock = category.stockQuantity;
                  return (
                    <div key={category.id} className={`${CATEGORY_GRID} items-center border-t border-souq-divider py-3 text-[13.5px] text-souq-ink hover:bg-souq-hover`}>
                      <span className="block h-5 w-5 rounded-md border-[1.5px] border-[#D5DAE0] bg-white" aria-hidden="true" />
                      <span className="min-w-0 truncate font-semibold">{category.name}</span>
                      <span className="text-right tabular-nums">{category.productCount ?? 0}</span>
                      <span className="flex justify-end">
                        {stock === undefined ? (
                          <span className="text-souq-muted">—</span>
                        ) : stock <= 0 ? (
                          <span className="souq-pill souq-pill-red"><PackageX aria-hidden="true" />Out of stock</span>
                        ) : (
                          <span className="tabular-nums">{stock.toLocaleString()}</span>
                        )}
                      </span>
                      <RowActionsMenu
                        label={`Actions for ${category.name}`}
                        items={[
                          { label: "Edit category", icon: Pencil, onClick: () => openForm(category) },
                          { label: "Delete category", icon: Trash2, danger: true, onClick: () => setDeleteTarget(category) },
                        ]}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="border-t border-souq-divider p-10">
              <NoData title="No Categories Found" description="Try adjusting filters or add a new category to get started." />
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-souq-divider px-[22px] py-2.5">
            <span className="text-[12.5px] text-souq-muted">
              {pagination.totalItems > 0
                ? `Showing ${(pagination.page - 1) * pagination.pageSize + 1}–${Math.min(pagination.page * pagination.pageSize, pagination.totalItems)} of ${pagination.totalItems} categories`
                : "No categories yet"}
            </span>
            <TablePagination
              currentPage={pagination.page}
              totalPages={pagination.totalPages}
              totalItems={pagination.totalItems}
              pageSize={pagination.pageSize}
              onPageChange={setCurrentPage}
            />
          </div>
        </section>
      <DrawerPanel
        open={isFormVisible}
        title={selectedProduct ? "Edit category" : "Create category"}
        onClose={closeForm}
        showMinimize={false}
        bodyClassName="flex flex-col"
      >
        <form onSubmit={submitCategory} className="flex min-h-0 flex-1 flex-col" noValidate>
          <div className="flex-1 overflow-y-auto p-6">
            <label htmlFor="cat-name" className="mb-1.5 block text-[13px] font-medium text-souq-ink">
              Category name <span className="text-[#EE4445]">*</span>
            </label>
            <input
              id="cat-name"
              type="text"
              autoFocus
              value={name}
              placeholder="e.g. Electronics"
              onChange={(e) => {
                const value = e.target.value;
                setname(value);
                validateField("name", value, categoryNameRule);
              }}
              onBlur={(e) => validateField("name", e.target.value, categoryNameRule)}
              maxLength={80}
              className="min-h-[48px] w-full rounded-xl border border-souq-line bg-white px-3.5 text-sm text-souq-ink outline-none transition placeholder:text-souq-muted focus:border-souq-teal focus:shadow-[0_0_0_3px_rgba(2,199,176,0.16)]"
            />
            {errors.name && <p className="souq-field-error">{errors.name}</p>}
          </div>
          <div className="flex gap-3 border-t border-souq-divider p-4">
            <button type="button" onClick={closeForm} className="min-h-[48px] flex-1 rounded-xl border border-souq-line bg-white px-[18px] text-sm font-semibold text-souq-ink hover:bg-souq-control">
              Cancel
            </button>
            <Button type="submit" loading={isSubmitting} loadingText={selectedProduct ? "Updating..." : "Creating..."} variant="primary" size="lg" className="flex-1">
              {selectedProduct ? "Save changes" : "Create category"}
            </Button>
          </div>
        </form>
      </DrawerPanel>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete this category?"
        description={`This permanently removes “${deleteTarget?.name}”. Products linked to this category may be affected. This can't be undone.`}
        confirmText="Delete category"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          const target = deleteTarget;
          setDeleteTarget(null);
          handleremove(target.id);
        }}
      />
    </div>
  );
}

export default Categorypage;
