cmake_minimum_required(VERSION 3.22.1)
project(local_ai_engine)

add_library(
    llama_engine
    SHARED
    llama_jni.cpp
)

find_library(log-lib log)

target_link_libraries(
    llama_engine
    ${log-lib}
)
