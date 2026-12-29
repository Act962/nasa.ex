"use client";

import { useState } from "react";
import { useForgeProducts } from "../../hooks/use-forge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Archive, FileSpreadsheet, Plus, Search } from "lucide-react";
import { ProductModal, type Product } from "./product-modal";
import { ProductList } from "./product-list";
import { ImportCatalogDialog } from "./import-catalog-dialog";
import { ProductRemoveDialog } from "./product-remove-dialog";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";

export function ProductsTab() {
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isShowingArchived, setIsShowingArchived] = useState(false);

  const { data, isLoading } = useForgeProducts(search || undefined, isShowingArchived);
  const canSeeCost = data?.canSeeCost ?? false;
  const removingProduct = data?.products.find((product) => product.id === deleteId) ?? null;

  const handleEdit = (product: Product) => {
    setEditing(product);
    setModalOpen(true);
  };

  const handleAdd = () => {
    setEditing(null);
    setModalOpen(true);
  };

  return (
    <div className="space-y-4">
      <div className="space-y-3 md:hidden">
        <Button
          className="h-11 w-full gap-1.5 rounded-full"
          onClick={handleAdd}
          data-guide={GUIDE_ANCHORS.forgeNewProductButton.id}
        >
          <Plus className="size-4" />
          Novo produto
        </Button>
        {canSeeCost && (
          <Button variant="outline" className="h-11 w-full gap-1.5 rounded-full" onClick={() => setIsImportOpen(true)}>
            <FileSpreadsheet className="size-4" /> Importar planilha
          </Button>
        )}
        <Button variant={isShowingArchived ? "default" : "outline"} className="h-11 w-full gap-1.5 rounded-full" onClick={() => setIsShowingArchived((value) => !value)}>
          <Archive className="size-4" /> {isShowingArchived ? "Ver produtos ativos" : "Ver arquivados"}
        </Button>
        <div className="sticky top-0 z-10 -mx-1 bg-background/95 px-1 py-1 backdrop-blur">
          <div className="relative">
            <Search className="absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              className="h-11 rounded-full bg-muted pl-10"
              placeholder="Buscar por nome ou SKU..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
        </div>
      </div>

      <div className="flex items-center gap-3 max-md:hidden">
        <div className="relative flex-1 max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
          <Input
            className="pl-9"
            placeholder="Buscar por nome ou SKU..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <Button variant={isShowingArchived ? "default" : "outline"} size="sm" className="gap-1.5" onClick={() => setIsShowingArchived((value) => !value)}>
          <Archive className="size-4" /> {isShowingArchived ? "Ver ativos" : "Arquivados"}
        </Button>
        {canSeeCost && (
          <Button
            variant="outline"
            size="sm"
            className="ml-auto gap-1.5"
            onClick={() => setIsImportOpen(true)}
            data-guide={GUIDE_ANCHORS.forgeImportCatalog.id}
          >
            <FileSpreadsheet className="size-4" /> Importar planilha
          </Button>
        )}
        <Button
          className={canSeeCost ? "gap-1.5" : "ml-auto gap-1.5"}
          onClick={handleAdd}
          size="sm"
          data-guide={GUIDE_ANCHORS.forgeNewProductButton.id}
        >
          <Plus className="size-4" />
          Novo Produto
        </Button>
      </div>

      {isShowingArchived ? <p className="text-sm text-muted-foreground">Produtos arquivados não aparecem nas propostas novas. Use a lixeira para restaurar ou remover.</p> : null}
      <ProductList
        isLoading={isLoading}
        products={data?.products ?? []}
        onEdit={handleEdit}
        onDelete={setDeleteId}
        onAdd={handleAdd}
        isArchivedView={isShowingArchived}
      />

      <ProductModal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditing(null);
        }}
        product={editing}
        canSeeCost={canSeeCost}
      />

      <ImportCatalogDialog open={isImportOpen} onOpenChange={setIsImportOpen} />

      <ProductRemoveDialog product={removingProduct} onClose={() => setDeleteId(null)} />
    </div>
  );
}
