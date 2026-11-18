package com.localagent

import android.view.View
import androidx.test.core.app.ActivityScenario
import androidx.test.espresso.Espresso.onView
import androidx.test.espresso.assertion.ViewAssertions.matches
import androidx.test.espresso.matcher.ViewMatchers.isDisplayed
import androidx.test.espresso.matcher.ViewMatchers.withId
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.filters.LargeTest
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

/**
 * Espresso smoke coverage for the React Native host activity.
 *
 * The assertions stay at the native surface (window + content container) so the
 * test does not depend on JavaScript bundle contents or Metro being reachable.
 */
@RunWith(AndroidJUnit4::class)
@LargeTest
class MainActivityEspressoTest {

    @Test
    fun reactContentContainerIsDisplayed() {
        ActivityScenario.launch(MainActivity::class.java).use {
            onView(withId(android.R.id.content)).check(matches(isDisplayed()))
        }
    }

    @Test
    fun activityInflatesADecorViewWithChildren() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            scenario.onActivity { activity ->
                assertFalse("Activity finished during launch", activity.isFinishing)

                val decor: View = activity.window.decorView
                assertNotNull(decor)
                assertTrue("Decor view is not attached", decor.isAttachedToWindow)
                assertTrue(
                    "Decor view has no content hierarchy",
                    (decor as android.view.ViewGroup).childCount > 0
                )
            }
        }
    }

    @Test
    fun activitySurvivesConfigurationRecreation() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            scenario.recreate()

            scenario.onActivity { activity ->
                assertFalse(activity.isFinishing)
                assertTrue(activity.window.decorView.isAttachedToWindow)
            }
        }
    }
}
