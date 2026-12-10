package com.wisecatchess.core

/** The Cat's first words (the shelf screen). */
object Cat {
    fun hello(name: String?): String = if (name.isNullOrBlank()) "Привет! Я Учёный Кот." else "Привет, $name! Порешаем?"
}
