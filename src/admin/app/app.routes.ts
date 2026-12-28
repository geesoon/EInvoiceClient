import { Routes } from '@angular/router';
import { DashboardComponent } from './pages/dashboard/dashboard';
import { TenantComponent } from './pages/tenant/tenant';
import { InvoicesComponent } from './pages/invoices/invoices';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
  { path: 'dashboard', component: DashboardComponent },
  { path: 'tenant', component: TenantComponent },
  { path: 'invoices', component: InvoicesComponent },
];
