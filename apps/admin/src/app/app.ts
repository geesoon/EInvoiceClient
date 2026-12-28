import { Component, inject, signal } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { AdminApi } from './admin-api';

@Component({
  imports: [RouterLink, RouterOutlet],
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
})
export class App {
  protected readonly title = signal('admin');
  protected readonly signedIn = signal(false);
  protected readonly apiKey = signal('');
  protected readonly error = signal('');
  private readonly api = inject(AdminApi);

  constructor() {
    void this.api.restoreSession().then((active) => this.signedIn.set(active));
  }

  protected async signIn(): Promise<void> {
    this.error.set('');
    try {
      await this.api.openSession(this.apiKey());
      this.apiKey.set('');
      this.signedIn.set(true);
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'Unable to sign in');
    }
  }

  protected async signOut(): Promise<void> {
    await this.api.logout();
    this.signedIn.set(false);
  }
}
