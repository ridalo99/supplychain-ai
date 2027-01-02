import { DatePipe } from '@angular/common';
import { Component, effect, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, Material, InventoryCatalog, InventoryDetail, Status } from './api';

@Component({
  selector: 'sc-inventory',
  imports: [DatePipe, FormsModule],
  templateUrl: './inventory.html',
})
export class Inventory {
  readonly canCount=input(false);
  readonly materials=signal<Material[]>([]);
  readonly branch=signal('Nord');
  readonly stockNote=signal('');
  readonly saving=signal(false);
  private revision=0;
  async loadMaterials(location:string){
    const revision=++this.revision;
    this.branch.set(location);this.stockNote.set('');this.materials.set([]);
    try{
      const data=await this.api().ingredients(location);
      if(this.revision===revision)this.materials.set(data);
    }catch{if(this.revision===revision)this.stockNote.set('Zutaten konnten nicht geladen werden.');}
  }
  async record(item:Material){
    this.saving.set(true);this.stockNote.set('');
    try{
      await this.api().count(this.branch(),item);
      item.version++;
      this.stockNote.set(item.name+' gespeichert.');
    }catch{this.stockNote.set('Nicht gespeichert. Bitte Bestände aktualisieren und die Menge prüfen.');}
    finally{this.saving.set(false);}
  }
  shown(){return this.materials().filter(i=>(i.name+' '+i.profile+' '+i.sku).toLowerCase().includes(this.search().trim().toLowerCase()));}
  readonly api = input.required<Api>();
  readonly sku = input<string | undefined>();
  readonly baseHref = input.required<string>();
  readonly proposalBaseHref = input.required<string>();
  readonly canReceive = input.required<boolean>();
  readonly openArticle = output<{ event: MouseEvent; sku?: string }>();
  readonly openProposal = output<{ event: MouseEvent; id: string; receipt: boolean }>();

  protected readonly catalog = signal<InventoryCatalog | null>(null);
  protected readonly detail = signal<InventoryDetail | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly search = signal('');
  protected readonly openOnly = signal(false);
  protected readonly page = signal(1);
  private readonly refreshVersion = signal(0);

  constructor() {
    effect(()=>{this.refreshVersion();if(!this.sku())void this.loadMaterials(this.branch());});
    effect(onCleanup => {
      const sku = this.sku();
      const search = this.search();
      const openOnly = this.openOnly();
      const page = this.page();
      this.refreshVersion();
      this.loading.set(true);
      this.error.set('');
      let active = true;
      const timer = setTimeout(async () => {
        try {
          if (sku) {
            const result = await this.api().inventoryArticle(sku);
            if (active) this.detail.set(result);
          } else {
            const result = await this.api().inventory(search, openOnly, page);
            if (active) this.catalog.set(result);
          }
        } catch (error) {
          if (active) this.error.set(error instanceof Error ? error.message : 'Lagerdaten konnten nicht geladen werden.');
        } finally {
          if (active) this.loading.set(false);
        }
      }, sku ? 0 : 160);
      onCleanup(() => {
        active = false;
        clearTimeout(timer);
      });
    });
  }

  protected refresh(): void {
    this.refreshVersion.update(version => version + 1);
  }

  protected changeSearch(value: string): void {
    this.search.set(value);
    this.page.set(1);
  }

  protected changeOpenOnly(value: boolean): void {
    this.openOnly.set(value);
    this.page.set(1);
  }

  protected articleHref(sku: string): string {
    const link = new URL(this.baseHref());
    link.searchParams.set('artikel', sku);
    return link.href;
  }

  protected proposalHref(id: string, receipt: boolean): string {
    const link = new URL(this.proposalBaseHref());
    link.searchParams.set('vorgang', id);
    if (receipt) link.hash = 'receiving-title';
    return link.href;
  }

  protected statusLabel(status: Status | null): string {
    switch (status) {
      case 'SENT': return 'ERP bestätigt';
      case 'APPROVED': return 'ERP-Bestätigung ausstehend';
      case 'FAILED': return 'ERP-Zustellung klären';
      default: return 'Erwarteter Zugang';
    }
  }
}
