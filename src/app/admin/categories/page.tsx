'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  FolderTree,
  ImagePlus,
  Loader2,
  Pencil,
  Plus,
  Power,
  Save,
  Search,
  Star,
  Trash2,
  TrendingUp,
  Upload,
  X,
} from 'lucide-react';
import { adminApi } from '@/lib/api';
import { CATEGORY_ICON_MAP, getCategoryIcon } from '@/lib/categoryIcons';
import { assertOk, getErrorMessage, slugify } from '@/lib/admin-utils';
import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  FieldLabel,
  Modal,
  PageHeader,
  TableSkeleton,
  inputClass,
  selectClass,
} from '@/components/admin/AdminUI';
import toast from 'react-hot-toast';

interface Category {
  id: number;
  name: string;
  slug: string;
  icon?: string | null;
  image?: string | null;
  description?: string | null;
  parent_id?: number | null;
  is_active?: boolean;
  is_featured?: boolean;
  is_trending?: boolean;
  category_badge?: string | null;
  sort_order?: number;
  ads_count?: number;
  children_count?: number;
  children?: Category[];
}

interface CategoryForm {
  name: string;
  slug: string;
  icon: string;
  image: string;
  description: string;
  parent_id: string;
  is_active: boolean;
  is_featured: boolean;
  is_trending: boolean;
  category_badge: string;
  sort_order: string;
}

const EMPTY_FORM: CategoryForm = {
  name: '',
  slug: '',
  icon: '',
  image: '',
  description: '',
  parent_id: '',
  is_active: true,
  is_featured: false,
  is_trending: false,
  category_badge: '',
  sort_order: '0',
};

const ICON_NAMES = Object.keys(CATEGORY_ICON_MAP);

function filterTree(nodes: Category[], query: string): Category[] {
  const q = query.trim().toLowerCase();
  if (!q) return nodes;
  const result: Category[] = [];
  for (const node of nodes) {
    const children = node.children ? filterTree(node.children, query) : [];
    const matches =
      node.name.toLowerCase().includes(q) || (node.slug || '').toLowerCase().includes(q);
    if (matches || children.length > 0) {
      result.push({ ...node, children });
    }
  }
  return result;
}

function collectDescendantIds(category: Category): Set<number> {
  const ids = new Set<number>();
  const walk = (nodes?: Category[]) => {
    (nodes || []).forEach((child) => {
      ids.add(child.id);
      walk(child.children);
    });
  };
  walk(category.children);
  return ids;
}

function buildTreeFromFlat(all: Category[]): Category[] {
  const map = new Map<number, Category>();
  all.forEach((c) => map.set(c.id, { ...c, children: [] }));
  const roots: Category[] = [];
  map.forEach((cat) => {
    const parentId = cat.parent_id;
    if (parentId && map.has(Number(parentId))) {
      map.get(Number(parentId))!.children!.push(cat);
    } else {
      roots.push(cat);
    }
  });
  const sortNodes = (nodes: Category[]) => {
    nodes.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.name.localeCompare(b.name));
    nodes.forEach((n) => n.children && sortNodes(n.children));
  };
  sortNodes(roots);
  return roots;
}

export default function CategoriesPage() {
  const [tree, setTree] = useState<Category[]>([]);
  const [all, setAll] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set());

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [form, setForm] = useState<CategoryForm>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [busyId, setBusyId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadCategories = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const res = await adminApi.getCategories();
      const payload = assertOk(res);
      const flat: Category[] = Array.isArray(payload?.all)
        ? payload.all
        : Array.isArray(payload?.data)
        ? payload.data
        : [];
      const treeData: Category[] = Array.isArray(payload?.tree)
        ? payload.tree
        : buildTreeFromFlat(flat);
      setAll(flat);
      setTree(treeData);
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to load categories.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  const visibleTree = useMemo(() => filterTree(tree, search), [tree, search]);

  const toggleExpand = (id: number) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const openCreate = (parent?: Category) => {
    setEditing(null);
    setForm({
      ...EMPTY_FORM,
      parent_id: parent ? String(parent.id) : '',
      sort_order: '0',
    });
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (category: Category) => {
    setEditing(category);
    setForm({
      name: category.name || '',
      slug: category.slug || '',
      icon: category.icon || '',
      image: category.image || '',
      description: category.description || '',
      parent_id: category.parent_id ? String(category.parent_id) : '',
      is_active: category.is_active !== false,
      is_featured: Boolean(category.is_featured),
      is_trending: Boolean(category.is_trending),
      category_badge: category.category_badge || '',
      sort_order: String(category.sort_order ?? 0),
    });
    setFormError(null);
    setModalOpen(true);
  };

  const closeModal = () => {
    if (saving) return;
    setModalOpen(false);
    setEditing(null);
  };

  const handleNameChange = (value: string) => {
    setForm((prev) => ({
      ...prev,
      name: value,
      slug: !editing ? slugify(value) : prev.slug,
    }));
  };

  const handleUpload = async (file: File) => {
    setUploading(true);
    setFormError(null);
    try {
      const res = await adminApi.uploadCategoryImage(file);
      const payload = assertOk(res);
      const url = payload?.url || payload?.data?.url || '';
      if (!url) throw new Error('Upload did not return an image URL');
      setForm((prev) => ({ ...prev, image: url }));
      toast.success('Image uploaded');
    } catch (err) {
      setFormError(getErrorMessage(err, 'Image upload failed.'));
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const parentOptions = useMemo(() => {
    const byId = new Map<number, Category>();
    all.forEach((c) => byId.set(c.id, c));
    const getDepth = (cat: Category): number => {
      let depth = 0;
      let current = cat;
      const seen = new Set<number>();
      while (current.parent_id && byId.has(Number(current.parent_id)) && !seen.has(current.id)) {
        seen.add(current.id);
        depth++;
        current = byId.get(Number(current.parent_id))!;
      }
      return depth;
    };
    const excluded = editing ? collectDescendantIds(editing) : new Set<number>();
    return all
      .filter((c) => c.id !== editing?.id && !excluded.has(c.id))
      .map((c) => ({ id: c.id, depth: getDepth(c), name: c.name }))
      .sort((a, b) => a.depth - b.depth || a.name.localeCompare(b.name));
  }, [all, editing]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const name = form.name.trim();
    const slug = form.slug.trim();
    if (!name) {
      setFormError('Category name is required.');
      return;
    }
    if (!slug) {
      setFormError('Category slug is required.');
      return;
    }
    const sortOrder = Number(form.sort_order);
    if (!Number.isFinite(sortOrder) || sortOrder < 0) {
      setFormError('Sort order must be a non-negative number.');
      return;
    }

    const payload: Record<string, any> = {
      name,
      slug,
      icon: form.icon.trim() || null,
      image: form.image.trim() || null,
      description: form.description.trim() || null,
      parent_id: form.parent_id ? Number(form.parent_id) : null,
      is_active: form.is_active,
      is_featured: form.is_featured,
      is_trending: form.is_trending,
      category_badge: form.category_badge.trim() || null,
      sort_order: Math.floor(sortOrder),
    };

    setSaving(true);
    try {
      if (editing) {
        assertOk(await adminApi.updateCategory(editing.id, payload));
        toast.success('Category updated');
      } else {
        assertOk(await adminApi.createCategory(payload));
        toast.success('Category created');
      }
      setModalOpen(false);
      setEditing(null);
      await loadCategories(true);
    } catch (err) {
      setFormError(getErrorMessage(err, 'Unable to save category.'));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (category: Category) => {
    setBusyId(category.id);
    try {
      assertOk(await adminApi.updateCategory(category.id, { is_active: category.is_active === false }));
      toast.success(category.is_active === false ? 'Category activated' : 'Category deactivated');
      await loadCategories(true);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Unable to update category status.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      assertOk(await adminApi.deleteCategory(deleteTarget.id));
      toast.success('Category deleted');
      setDeleteTarget(null);
      await loadCategories(true);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Unable to delete category.'));
    } finally {
      setDeleting(false);
    }
  };

  const handleMove = async (category: Category, direction: -1 | 1) => {
    const siblings = all
      .filter((c) => (c.parent_id ?? null) === (category.parent_id ?? null))
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.name.localeCompare(b.name));
    const index = siblings.findIndex((s) => s.id === category.id);
    const targetIndex = index + direction;
    if (index < 0 || targetIndex < 0 || targetIndex >= siblings.length) return;
    const reordered = [...siblings];
    [reordered[index], reordered[targetIndex]] = [reordered[targetIndex], reordered[index]];
    const items = reordered.map((item, i) => ({ id: item.id, sort_order: i }));
    setBusyId(category.id);
    try {
      assertOk(await adminApi.reorderCategories(items));
      toast.success('Category order updated');
      await loadCategories(true);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Unable to reorder categories.'));
    } finally {
      setBusyId(null);
    }
  };

  const isSearching = search.trim().length > 0;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Categories"
        description="Organise the marketplace taxonomy, subcategories and display order."
        actions={
          <button
            type="button"
            onClick={() => openCreate()}
            className="inline-flex items-center gap-2 rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-primary-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2"
          >
            <Plus className="h-4 w-4" />
            Add Category
          </button>
        }
      />

      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 p-4">
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search categories..."
              aria-label="Search categories"
              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500/20"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear search"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <TableSkeleton rows={7} cols={6} />
        ) : error ? (
          <div className="p-4">
            <ErrorState message={error} onRetry={() => loadCategories()} />
          </div>
        ) : visibleTree.length === 0 ? (
          <EmptyState
            icon={FolderTree}
            title={isSearching ? 'No matching categories' : 'No categories yet'}
            description={
              isSearching
                ? 'Try a different search term.'
                : 'Create your first category to start organising listings.'
            }
            action={
              isSearching ? (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
                >
                  Clear search
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => openCreate()}
                  className="inline-flex items-center gap-2 rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white hover:bg-primary-700"
                >
                  <Plus className="h-4 w-4" />
                  Add Category
                </button>
              )
            }
          />
        ) : (
          <div className="divide-y divide-slate-100">
            {visibleTree.map((cat) => (
              <CategoryNode
                key={cat.id}
                category={cat}
                depth={0}
                all={all}
                expandedIds={expandedIds}
                forceExpanded={isSearching}
                busyId={busyId}
                onToggle={toggleExpand}
                onAddChild={openCreate}
                onEdit={openEdit}
                onToggleActive={handleToggleActive}
                onDelete={setDeleteTarget}
                onMove={handleMove}
              />
            ))}
          </div>
        )}
      </div>

      {/* Create / edit modal */}
      <Modal
        open={modalOpen}
        onClose={closeModal}
        title={editing ? `Edit category: ${editing.name}` : form.parent_id ? 'Add subcategory' : 'Add category'}
        subtitle={editing ? `Category #${editing.id}` : undefined}
        maxWidth="max-w-2xl"
        footer={
          <>
            <button
              type="button"
              disabled={saving}
              onClick={closeModal}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="admin-category-form"
              disabled={saving || uploading}
              className="inline-flex items-center gap-2 rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white hover:bg-primary-700 disabled:opacity-50"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              {editing ? 'Save changes' : 'Create category'}
            </button>
          </>
        }
      >
        <form id="admin-category-form" onSubmit={handleSave} className="space-y-4" noValidate>
          {formError && (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <FieldLabel htmlFor="category-name">Name</FieldLabel>
              <input
                id="category-name"
                type="text"
                value={form.name}
                onChange={(e) => handleNameChange(e.target.value)}
                className={inputClass}
                placeholder="e.g. Vehicles"
                maxLength={255}
                required
              />
            </div>
            <div>
              <FieldLabel htmlFor="category-slug">Slug</FieldLabel>
              <input
                id="category-slug"
                type="text"
                value={form.slug}
                onChange={(e) => setForm((prev) => ({ ...prev, slug: slugify(e.target.value) }))}
                className={inputClass}
                placeholder="e.g. vehicles"
                maxLength={255}
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <FieldLabel htmlFor="category-parent">Parent category</FieldLabel>
              <select
                id="category-parent"
                value={form.parent_id}
                onChange={(e) => setForm((prev) => ({ ...prev, parent_id: e.target.value }))}
                className={selectClass}
              >
                <option value="">None (Top-level)</option>
                {parentOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {'— '.repeat(opt.depth)}
                    {opt.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel htmlFor="category-sort">Sort order</FieldLabel>
              <input
                id="category-sort"
                type="number"
                min="0"
                step="1"
                value={form.sort_order}
                onChange={(e) => setForm((prev) => ({ ...prev, sort_order: e.target.value }))}
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <FieldLabel>Icon</FieldLabel>
            <div className="rounded-xl border border-slate-200">
              <div className="flex items-center gap-2 border-b border-slate-100 px-3 py-2.5">
                {form.icon ? (
                  (() => {
                    const Icon = getCategoryIcon(form.icon);
                    return <Icon className="h-5 w-5 text-primary-600" />;
                  })()
                ) : (
                  <FolderTree className="h-5 w-5 text-slate-400" />
                )}
                <span className="text-sm text-slate-700">{form.icon || 'No icon selected'}</span>
                {form.icon && (
                  <button
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, icon: '' }))}
                    className="ml-auto text-xs font-medium text-slate-500 hover:text-slate-700"
                  >
                    Clear
                  </button>
                )}
              </div>
              <div className="grid max-h-36 grid-cols-8 gap-1 overflow-y-auto p-2 sm:grid-cols-10">
                {ICON_NAMES.map((name) => {
                  const Icon = CATEGORY_ICON_MAP[name];
                  const selected = form.icon === name;
                  return (
                    <button
                      key={name}
                      type="button"
                      title={name}
                      aria-label={`Select icon ${name}`}
                      aria-pressed={selected}
                      onClick={() => setForm((prev) => ({ ...prev, icon: name }))}
                      className={`flex h-9 w-9 items-center justify-center rounded-lg transition ${
                        selected
                          ? 'bg-primary-500 text-white shadow-sm'
                          : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div>
            <FieldLabel htmlFor="category-image">Category image</FieldLabel>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="category-image"
                type="text"
                value={form.image}
                onChange={(e) => setForm((prev) => ({ ...prev, image: e.target.value }))}
                className={inputClass}
                placeholder="Image URL or upload a file"
              />
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/svg+xml"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleUpload(file);
                }}
              />
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex flex-shrink-0 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                Upload
              </button>
            </div>
            {form.image && (
              <div className="mt-2 flex items-center gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={form.image}
                  alt="Category preview"
                  className="h-14 w-14 rounded-lg border border-slate-200 object-cover"
                />
                <button
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, image: '' }))}
                  className="text-xs font-medium text-rose-600 hover:text-rose-700"
                >
                  Remove image
                </button>
              </div>
            )}
          </div>

          <div>
            <FieldLabel htmlFor="category-badge">Badge label (optional)</FieldLabel>
            <input
              id="category-badge"
              type="text"
              value={form.category_badge}
              onChange={(e) => setForm((prev) => ({ ...prev, category_badge: e.target.value }))}
              className={inputClass}
              placeholder="e.g. Popular"
              maxLength={50}
            />
          </div>

          <div>
            <FieldLabel htmlFor="category-description">Description (optional)</FieldLabel>
            <textarea
              id="category-description"
              rows={3}
              value={form.description}
              onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
              className={inputClass}
              placeholder="Short description shown on category pages"
            />
          </div>

          <div className="rounded-xl border border-slate-200 p-3.5">
            <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">Visibility & flags</p>
            <div className="flex flex-wrap gap-4">
              <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={form.is_active}
                  onChange={(e) => setForm((prev) => ({ ...prev, is_active: e.target.checked }))}
                  className="h-4 w-4 rounded border-slate-300 text-primary-600 focus:ring-primary-500"
                />
                Active (visible on marketplace)
              </label>
              <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={form.is_featured}
                  onChange={(e) => setForm((prev) => ({ ...prev, is_featured: e.target.checked }))}
                  className="h-4 w-4 rounded border-slate-300 text-primary-600 focus:ring-primary-500"
                />
                Featured
              </label>
              <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={form.is_trending}
                  onChange={(e) => setForm((prev) => ({ ...prev, is_trending: e.target.checked }))}
                  className="h-4 w-4 rounded border-slate-300 text-primary-600 focus:ring-primary-500"
                />
                Trending
              </label>
            </div>
          </div>
        </form>
      </Modal>

      {/* Delete confirm */}
      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete category"
        description={
          <>
            Permanently delete <span className="font-medium text-slate-800">{deleteTarget?.name}</span>?
            {(deleteTarget?.children?.length ?? 0) > 0 || (deleteTarget?.children_count ?? 0) > 0 ? (
              <span className="mt-2 block text-rose-600">
                This category has subcategories. Deleting it may affect them and the ads linked to it.
              </span>
            ) : (deleteTarget?.ads_count ?? 0) > 0 ? (
              <span className="mt-2 block text-rose-600">
                This category has {deleteTarget?.ads_count} linked advertisement(s).
              </span>
            ) : null}
          </>
        }
        confirmLabel="Delete Category"
        tone="danger"
        loading={deleting}
        onCancel={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        onConfirm={handleDelete}
      />
    </div>
  );
}

function CategoryNode({
  category,
  depth,
  all,
  expandedIds,
  forceExpanded,
  busyId,
  onToggle,
  onAddChild,
  onEdit,
  onToggleActive,
  onDelete,
  onMove,
}: {
  category: Category;
  depth: number;
  all: Category[];
  expandedIds: Set<number>;
  forceExpanded: boolean;
  busyId: number | null;
  onToggle: (id: number) => void;
  onAddChild: (parent: Category) => void;
  onEdit: (category: Category) => void;
  onToggleActive: (category: Category) => void;
  onDelete: (category: Category) => void;
  onMove: (category: Category, direction: -1 | 1) => void;
}) {
  const children = category.children || [];
  const hasChildren = children.length > 0;
  const isExpanded = forceExpanded || expandedIds.has(category.id);
  const busy = busyId === category.id;
  const active = category.is_active !== false;
  const Icon = getCategoryIcon(category.icon);

  const siblings = all
    .filter((c) => (c.parent_id ?? null) === (category.parent_id ?? null))
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.name.localeCompare(b.name));
  const siblingIndex = siblings.findIndex((s) => s.id === category.id);
  const canMoveUp = siblingIndex > 0;
  const canMoveDown = siblingIndex >= 0 && siblingIndex < siblings.length - 1;

  return (
    <div>
      <div
        className={`flex flex-col gap-3 px-4 py-3.5 transition hover:bg-slate-50/60 sm:flex-row sm:items-center sm:px-5 ${
          depth > 0 ? 'bg-slate-50/30' : ''
        }`}
        style={{ paddingLeft: `${Math.min(depth, 4) * 24 + 16}px` }}
      >
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {hasChildren ? (
            <button
              type="button"
              onClick={() => onToggle(category.id)}
              aria-label={isExpanded ? `Collapse ${category.name}` : `Expand ${category.name}`}
              aria-expanded={isExpanded}
              className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            >
              {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            </button>
          ) : (
            <span className="h-7 w-7 flex-shrink-0" />
          )}

          {category.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={category.image}
              alt=""
              className="h-10 w-10 flex-shrink-0 rounded-lg border border-slate-200 object-cover"
              loading="lazy"
            />
          ) : (
            <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary-600">
              <Icon className="h-5 w-5" />
            </span>
          )}

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="truncate text-sm font-semibold text-slate-900">{category.name}</p>
              {!active && (
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">
                  Inactive
                </span>
              )}
              {category.is_featured && (
                <span title="Featured" className="text-amber-500">
                  <Star className="h-3.5 w-3.5 fill-current" />
                </span>
              )}
              {category.is_trending && (
                <span title="Trending" className="text-rose-500">
                  <TrendingUp className="h-3.5 w-3.5" />
                </span>
              )}
              {category.category_badge && (
                <span className="rounded-full bg-primary-50 px-2 py-0.5 text-[11px] font-medium text-primary-700">
                  {category.category_badge}
                </span>
              )}
            </div>
            <p className="mt-0.5 truncate text-xs text-slate-400">
              /{category.slug} · {category.ads_count ?? 0} ad{(category.ads_count ?? 0) === 1 ? '' : 's'}
              {category.children_count ? ` · ${category.children_count} subcategor${category.children_count === 1 ? 'y' : 'ies'}` : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:flex-shrink-0">
          <div className="mr-1 flex items-center gap-0.5 rounded-lg border border-slate-200 bg-white">
            <button
              type="button"
              disabled={!canMoveUp || busy}
              onClick={() => onMove(category, -1)}
              aria-label={`Move ${category.name} up`}
              title="Move up"
              className="rounded-l-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:cursor-not-allowed disabled:opacity-30"
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={!canMoveDown || busy}
              onClick={() => onMove(category, 1)}
              aria-label={`Move ${category.name} down`}
              title="Move down"
              className="rounded-r-lg border-l border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:cursor-not-allowed disabled:opacity-30"
            >
              <ArrowDown className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => onAddChild(category)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            title="Add subcategory"
          >
            <Plus className="h-3.5 w-3.5" />
            Subcategory
          </button>
          <button
            type="button"
            onClick={() => onToggleActive(category)}
            disabled={busy}
            aria-label={active ? `Deactivate ${category.name}` : `Activate ${category.name}`}
            title={active ? 'Deactivate' : 'Activate'}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium disabled:opacity-50 ${
              active
                ? 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                : 'border-emerald-200 bg-white text-emerald-700 hover:bg-emerald-50'
            }`}
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Power className="h-3.5 w-3.5" />}
            {active ? 'Deactivate' : 'Activate'}
          </button>
          <button
            type="button"
            onClick={() => onEdit(category)}
            aria-label={`Edit ${category.name}`}
            title="Edit"
            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(category)}
            aria-label={`Delete ${category.name}`}
            title="Delete"
            className="rounded-lg border border-rose-200 bg-white p-1.5 text-rose-600 hover:bg-rose-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {hasChildren && isExpanded && (
        <div className="divide-y divide-slate-100 border-t border-slate-100">
          {children.map((child) => (
            <CategoryNode
              key={child.id}
              category={child}
              depth={depth + 1}
              all={all}
              expandedIds={expandedIds}
              forceExpanded={forceExpanded}
              busyId={busyId}
              onToggle={onToggle}
              onAddChild={onAddChild}
              onEdit={onEdit}
              onToggleActive={onToggleActive}
              onDelete={onDelete}
              onMove={onMove}
            />
          ))}
        </div>
      )}
    </div>
  );
}
