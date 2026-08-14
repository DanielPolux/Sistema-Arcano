import { Component, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'app-login',
  imports: [FormsModule],
  templateUrl: './login.html',
  styleUrl: './login.scss',
})
export class Login {
  email = '';
  password = '';
  cargando = signal(false);
  error = signal<string | null>(null);

  constructor(
    private auth: AuthService,
    private router: Router,
  ) {}

  submit() {
    this.error.set(null);
    this.cargando.set(true);

    this.auth.login(this.email, this.password).subscribe({
      next: () => {
        this.cargando.set(false);
        // '/' resuelve al landing correcto según rol (dashboard para admin, horarios para el resto)
        this.router.navigate(['/']);
      },
      error: () => {
        this.cargando.set(false);
        this.error.set('Correo o contraseña incorrectos');
      },
    });
  }
}
