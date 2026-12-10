package com.wisecatchess.core

import org.junit.Assert.assertEquals
import org.junit.Test

class CatTest {
    @Test fun hello() {
        assertEquals("Привет! Я Учёный Кот.", Cat.hello(null))
        assertEquals("Привет, Тёма! Порешаем?", Cat.hello("Тёма"))
    }
}
